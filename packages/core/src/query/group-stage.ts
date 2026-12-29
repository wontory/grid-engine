import type { ChangeSet } from '../data/changes';
import { dependsOnAny } from '../data/columns';
import type { CompiledColumn } from '../data/columns';
import type { RowRecord } from '../data/record';
import type { EngineContext } from '../engine/context';
import { GridEngineError } from '../errors';
import type { AggregationFn, ColumnId, RowId } from '../types';
import { stableSignature } from '../utils/signature';
import { drain } from '../utils/yield';
import {
  addToSum,
  aggregate,
  aggregateRows,
  aggregationKey,
  emptySum,
  finishSum,
  isInvertible,
} from './aggregate';
import type { SumState } from './aggregate';
import { normalizeKey, toComparableNumber } from './compare';
import type { NormalizedQuery } from './normalize';
import { compareWithNil } from './sort-stage';
import type { CompiledSort } from './sort-stage';

export interface GroupNode {
  readonly kind: 'group';
  /** TanStack-compatible id: `column:value`, nested levels joined with `>`. */
  readonly id: string;
  readonly columnId: ColumnId;
  readonly value: unknown;
  /** Grouping level (0 for the outermost group). */
  readonly depth: number;
  readonly parentId: string | null;
  readonly leafIds: readonly RowId[];
  readonly aggregates: Readonly<Record<ColumnId, unknown>>;
  /** Nested groups, or `null` at the last grouping level (children are `leafIds`). */
  readonly children: readonly GroupNode[] | null;
}

export interface GroupResult {
  readonly roots: readonly GroupNode[];
  readonly byId: ReadonlyMap<string, GroupNode>;
  /** Leaf (innermost) group of every grouped row. Built on first use (incremental updates only). */
  readonly rowGroup: RowGroupIndex;
  readonly sums: ReadonlyMap<string, ReadonlyMap<ColumnId, SumState>>;
  /** Identity of grouping + aggregations + filter + sort; previous results are reused only when equal. */
  readonly signature: string;
  /** Row ids the groups were built from (reused as-is when unchanged). */
  readonly input: readonly RowId[];
  readonly stats: {
    reused: number;
    delta: number;
    recomputed: number;
    structure: 'rebuilt' | 'reused';
  };
}

/** Aggregation per column: the column definitions, overridden by the query. */
export function aggregationsFor<TData>(
  ctx: EngineContext<TData>,
  query: NormalizedQuery<TData>,
): Map<ColumnId, AggregationFn> {
  const out = new Map<ColumnId, AggregationFn>();
  for (const column of ctx.columns.list()) {
    if (column.def.aggregationFn) out.set(column.id, column.def.aggregationFn);
  }
  for (const [columnId, fn] of Object.entries(query.aggregations)) out.set(columnId, fn);
  return out;
}

interface GroupInput<TData> {
  ctx: EngineContext<TData>;
  query: NormalizedQuery<TData>;
  sort: CompiledSort<TData>;
  ids: readonly RowId[];
  previous?: GroupResult | undefined;
  changes?: ChangeSet<TData> | undefined;
  /** Rows whose filter/sort membership may have changed (they can enter or leave groups). */
  affected?: ReadonlySet<RowId> | undefined;
  /** Aggregates computed by a remote data source, keyed by group id. */
  remoteAggregates?: ReadonlyMap<string, Readonly<Record<ColumnId, unknown>>> | undefined;
}

/** Row id → innermost group id, built lazily: full computes never need it. */
export class RowGroupIndex {
  private map: Map<RowId, string> | undefined;

  constructor(private readonly leafGroups: () => Iterable<GroupNode>) {}

  get(id: RowId): string | undefined {
    if (!this.map) {
      const map = new Map<RowId, string>();
      for (const group of this.leafGroups()) {
        for (const rowId of group.leafIds) map.set(rowId, group.id);
      }
      this.map = map;
    }
    return this.map.get(id);
  }
}

function* leafGroupsOf(nodes: readonly GroupNode[]): Generator<GroupNode> {
  for (const node of nodes) {
    if (node.children) yield* leafGroupsOf(node.children);
    else yield node;
  }
}

type MergeableAggregationFn = 'min' | 'max' | 'extent';

/** Aggregations a parent can compute from its children's results instead of all its leaves. */
function isMergeable(fn: AggregationFn): fn is MergeableAggregationFn {
  return fn === 'min' || fn === 'max' || fn === 'extent';
}

/** True when `leafGroupId` is `groupId` or nested inside it. */
function within(leafGroupId: string | undefined, groupId: string): boolean {
  return (
    leafGroupId !== undefined && (leafGroupId === groupId || leafGroupId.startsWith(`${groupId}>`))
  );
}

/** Synchronous grouping (incremental updates). */
export function runGroup<TData>(input: GroupInput<TData>): GroupResult {
  return drain(groupStage(input));
}

/** Rows aggregated between two yields of the time-sliced group stage. */
const GROUP_SLICE = 65_536;

/**
 * Grouping and aggregation as a time-sliceable generator: it yields between groups once enough
 * rows were aggregated, so a large grouping does not block the main thread in one piece.
 */
export function* groupStage<TData>(input: GroupInput<TData>): Generator<void, GroupResult> {
  const { ctx, query, sort, ids, changes, remoteAggregates } = input;
  const { store, columns } = ctx;
  const aggregations = aggregationsFor(ctx, query);
  const aggregatedColumns = new Map<ColumnId, CompiledColumn<TData>>();
  for (const columnId of aggregations.keys())
    aggregatedColumns.set(columnId, columns.get(columnId));
  const signature = `${query.sortKey}|${stableSignature({
    g: query.grouping,
    a: [...aggregations].map(([id, fn]) => [id, aggregationKey(fn)]),
  })}`;
  const previous = input.previous?.signature === signature ? input.previous : undefined;
  const stats: GroupResult['stats'] = { reused: 0, delta: 0, recomputed: 0, structure: 'rebuilt' };

  // Rows whose contribution to a group may have changed.
  const affected = new Set<RowId>();
  let groupingTouched = false;
  if (previous && changes) {
    if (input.affected) for (const id of input.affected) affected.add(id);
    for (const id of changes.inserted) affected.add(id);
    for (const id of changes.deleted.keys()) affected.add(id);
    for (const [id, update] of changes.updated) {
      if (query.grouping.some((columnId) => dependsOnAny(columns.get(columnId), update.fields))) {
        groupingTouched = true;
        affected.add(id);
        continue;
      }
      for (const column of aggregatedColumns.values()) {
        if (dependsOnAny(column, update.fields)) {
          affected.add(id);
          break;
        }
      }
    }
  }

  // Same rows in the same order and no grouping value changed: the partition is still valid.
  const reuseStructure =
    previous !== undefined &&
    changes !== undefined &&
    !changes.isStructural &&
    !groupingTouched &&
    previous.input === ids;

  const valueOf = (record: RowRecord<TData>, columnId: ColumnId) =>
    columns.readValue(aggregatedColumns.get(columnId) ?? columns.get(columnId), record.data);
  const previousRecord = (id: RowId): RowRecord<TData> | undefined =>
    changes?.updated.get(id)?.previous ?? changes?.deleted.get(id) ?? store.get(id);

  // Records of innermost groups, when the partition was just built (saves an id lookup per leaf).
  const leafRecords = new Map<string, RowRecord<TData>[]>();
  const leavesOf = (node: GroupNode): readonly RowRecord<TData>[] =>
    leafRecords.get(node.id) ?? node.leafIds.map((id) => store.require(id));

  // ---------- structure ----------

  let roots: readonly GroupNode[];
  let rowGroup: RowGroupIndex;
  if (reuseStructure) {
    roots = previous.roots;
    rowGroup = previous.rowGroup;
    stats.structure = 'reused';
  } else {
    // Records are looked up once; partitions work on positions into these arrays.
    const records = new Array<RowRecord<TData>>(ids.length);
    const all = new Array<number>(ids.length);
    let position = 0;
    for (const id of ids) {
      records[position] = store.require(id);
      all[position] = position;
      position++;
    }
    const build = (
      level: number,
      parentId: string | null,
      rows: readonly number[],
    ): GroupNode[] => {
      const columnId = query.grouping[level];
      if (columnId === undefined) return [];
      const column = columns.get(columnId);
      const buckets = new Map<unknown, { value: unknown; rows: number[] }>();
      for (const row of rows) {
        const record = records[row];
        if (record === undefined) throw missingPosition(row);
        const value = columns.readValue(column, record.data);
        const key = normalizeKey(value);
        let bucket = buckets.get(key);
        if (!bucket) {
          bucket = { value, rows: [] };
          buckets.set(key, bucket);
        }
        bucket.rows.push(row);
      }
      const last = level === query.grouping.length - 1;
      const nodes: GroupNode[] = [];
      for (const bucket of buckets.values()) {
        const id = `${parentId === null ? '' : `${parentId}>`}${columnId}:${String(bucket.value)}`;
        const count = bucket.rows.length;
        const leafIds = new Array<RowId>(count);
        let k = 0;
        for (const row of bucket.rows) {
          const leafId = ids[row];
          if (leafId === undefined) throw missingPosition(row);
          leafIds[k] = leafId;
          k++;
        }
        if (last) {
          const leaves = new Array<RowRecord<TData>>(count);
          k = 0;
          for (const row of bucket.rows) {
            const record = records[row];
            if (record === undefined) throw missingPosition(row);
            leaves[k] = record;
            k++;
          }
          leafRecords.set(id, leaves);
        }
        nodes.push({
          kind: 'group',
          id,
          columnId,
          value: bucket.value,
          depth: level,
          parentId,
          leafIds,
          children: last ? null : build(level + 1, id, bucket.rows),
          aggregates: {},
        });
      }
      return nodes;
    };
    roots = query.grouping.length === 0 ? [] : build(0, null, all);
    const built = roots;
    rowGroup = new RowGroupIndex(() => leafGroupsOf(built));
  }

  // ---------- aggregates ----------

  const sums = new Map<string, ReadonlyMap<ColumnId, SumState>>();
  const previousGroup = (id: RowId) => previous?.rowGroup.get(id);

  const isDirty = (node: GroupNode, previousNode: GroupNode | undefined): boolean => {
    if (!previousNode || previousNode.leafIds.length !== node.leafIds.length) return true;
    if (affected.size === 0) return false;
    for (const id of affected) {
      if (within(previousGroup(id), node.id) || within(rowGroup.get(id), node.id)) return true;
    }
    return false;
  };

  const aggregateNode = (
    node: GroupNode,
    children: readonly GroupNode[] | null,
  ): Record<ColumnId, unknown> => {
    const previousNode = previous?.byId.get(node.id);
    const previousSums = previous?.sums.get(node.id);
    const out: Record<ColumnId, unknown> = {};
    const nodeSums = new Map<ColumnId, SumState>();
    const canDelta =
      previousNode !== undefined && previousSums !== undefined && changes !== undefined;
    let full = false;
    let delta = false;
    for (const [columnId, fn] of aggregations) {
      const column = aggregatedColumns.get(columnId);
      if (column === undefined) {
        throw new GridEngineError('QUERY', `Aggregated column "${columnId}" is not compiled.`);
      }
      if (isInvertible(fn)) {
        const previousState = previousSums?.get(columnId);
        let state: SumState;
        if (canDelta && previousState) {
          state = { ...previousState };
          for (const id of affected) {
            if (within(previousGroup(id), node.id)) {
              const before = previousRecord(id);
              if (before) addToSum(state, valueOf(before, columnId), -1);
            }
            if (within(rowGroup.get(id), node.id)) {
              const after = store.get(id);
              if (after) addToSum(state, valueOf(after, columnId), 1);
            }
          }
          delta = true;
        } else if (children) {
          // A parent's running sums are the sums of its children's.
          state = emptySum();
          for (const child of children) {
            const childState = sums.get(child.id)?.get(columnId);
            if (!childState) continue;
            state.sum += childState.sum;
            state.numeric += childState.numeric;
            state.rows += childState.rows;
          }
          full = true;
        } else {
          state = emptySum();
          for (const leaf of leavesOf(node)) {
            addToSum(state, columns.readValue(column, leaf.data), 1);
          }
          full = true;
        }
        nodeSums.set(columnId, state);
        out[columnId] = finishSum(fn, state);
        continue;
      }
      full = true;
      if (children && isMergeable(fn)) {
        out[columnId] = mergeFromChildren(
          fn,
          children.map((child) => child.aggregates[columnId]),
        );
        continue;
      }
      out[columnId] = aggregateRows(fn, leavesOf(node), (record) =>
        columns.readValue(column, record.data),
      );
    }
    sums.set(node.id, nodeSums);
    if (full) stats.recomputed++;
    else if (delta) stats.delta++;
    const remote = remoteAggregates?.get(node.id);
    return remote ? { ...out, ...remote } : out;
  };

  let sinceYield = 0;
  function* finalize(nodes: readonly GroupNode[]): Generator<void, GroupNode[]> {
    const out: GroupNode[] = [];
    for (const node of nodes) {
      const previousNode = previous?.byId.get(node.id);
      if (reuseStructure && previousNode === node && !isDirty(node, previousNode)) {
        // Untouched subtree: keep the very same objects (row models key their caches on them).
        copySums(node, previous, sums);
        stats.reused++;
        out.push(node);
        continue;
      }
      const children = node.children ? yield* finalize(node.children) : null;
      const previousSums = previous?.sums.get(node.id);
      if (!reuseStructure && previousNode && previousSums && !isDirty(node, previousNode)) {
        sums.set(node.id, previousSums);
        stats.reused++;
        out.push({ ...node, children, aggregates: previousNode.aggregates });
        continue;
      }
      out.push({ ...node, children, aggregates: aggregateNode(node, children) });
      // Leaf groups read every row once per aggregated column; parents mostly merge children.
      if (!children) sinceYield += node.leafIds.length * Math.max(1, aggregations.size);
      if (sinceYield >= GROUP_SLICE) {
        sinceYield = 0;
        yield;
      }
    }
    return out;
  }

  let finalized = yield* finalize(roots);
  const sortTouchesAggregates = sort.rules.some((rule) => aggregations.has(rule.column.id));
  if (!reuseStructure || sortTouchesAggregates) finalized = sortGroups(finalized, sort);

  const byId = new Map<string, GroupNode>();
  const index = (nodes: readonly GroupNode[]) => {
    for (const node of nodes) {
      byId.set(node.id, node);
      if (node.children) index(node.children);
    }
  };
  index(finalized);

  return { roots: finalized, byId, rowGroup, sums, signature, input: ids, stats };
}

function copySums(
  node: GroupNode,
  previous: GroupResult,
  into: Map<string, ReadonlyMap<ColumnId, SumState>>,
): void {
  const state = previous.sums.get(node.id);
  if (state) into.set(node.id, state);
  if (node.children) for (const child of node.children) copySums(child, previous, into);
}

function mergeFromChildren(fn: MergeableAggregationFn, values: readonly unknown[]): unknown {
  if (fn === 'extent') {
    let min: unknown;
    let max: unknown;
    for (const value of values) {
      if (!Array.isArray(value)) continue;
      const lo: unknown = value[0];
      const hi: unknown = value[1];
      if (min === undefined || isBelow(lo, min)) min = lo;
      if (max === undefined || isBelow(max, hi)) max = hi;
    }
    return min === undefined ? undefined : [min, max];
  }
  return aggregate(fn, values);
}

/** `a < b` on comparable numbers; false when either side has none (like a comparison with NaN). */
function isBelow(a: unknown, b: unknown): boolean {
  const x = toComparableNumber(a);
  const y = toComparableNumber(b);
  return x !== undefined && y !== undefined && x < y;
}

function missingPosition(position: number): GridEngineError {
  return new GridEngineError('QUERY', `Group input position ${position} is out of range.`);
}

/** Orders sibling groups by the sort rules: grouping value or aggregated value. */
function sortGroups<TData>(nodes: GroupNode[], sort: CompiledSort<TData>): GroupNode[] {
  const withChildren = nodes.map((node) =>
    node.children ? { ...node, children: sortGroups([...node.children], sort) } : node,
  );
  if (sort.empty || withChildren.length < 2) return withChildren;
  const order = new Map(withChildren.map((node, i) => [node, i]));
  return withChildren.sort((a, b) => {
    for (const rule of sort.rules) {
      const columnId = rule.column.id;
      let x: unknown;
      let y: unknown;
      if (columnId === a.columnId) {
        x = a.value;
        y = b.value;
      } else if (columnId in a.aggregates) {
        x = a.aggregates[columnId];
        y = b.aggregates[columnId];
      } else {
        continue;
      }
      const result = compareWithNil(rule, x, y);
      if (result !== 0) return result;
    }
    return (order.get(a) ?? 0) - (order.get(b) ?? 0);
  });
}
