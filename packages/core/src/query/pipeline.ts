import { LruCache } from '../cache/lru';
import type { ChangeSet } from '../data/changes';
import type { RowRecord } from '../data/record';
import type { EngineContext } from '../engine/context';
import type { ColumnId, RowId } from '../types';
import { mergeSorted, without } from '../utils/search';
import { now } from '../utils/yield';
import type { CompiledFilter, FilterResult } from './filter-stage';
import {
  CHUNK_SIZE,
  compileFilter,
  describePath,
  filterTouched,
  isNarrowing,
  narrowFilter,
  patchFilter,
  planAccess,
  runFilter,
} from './filter-stage';
import type { GroupNode, GroupResult } from './group-stage';
import { groupStage, runGroup } from './group-stage';
import type { NormalizedQuery } from './normalize';
import { isExpanded } from './normalize';
import type { DetailNode, OutputEntry } from './result';
import { ArrayResultView } from './result';
import type { CompiledSort } from './sort-stage';
import { compileSort, runSort, sortTouched } from './sort-stage';

export interface PipelineState<TData> {
  readonly query: NormalizedQuery<TData>;
  readonly filter: CompiledFilter<TData>;
  readonly filtered: FilterResult;
  readonly sort: CompiledSort<TData>;
  readonly sorted: readonly RowId[];
  readonly groups: GroupResult | null;
  readonly view: ArrayResultView<TData>;
  readonly strategy: string;
  /** Data version the state reflects. */
  readonly dataVersion: number;
  /**
   * Data version the groups were computed from. Differs from `dataVersion` when a time-sliced or
   * worker run read the live store after commits; the groups are then rebuilt instead of patched.
   */
  readonly groupsVersion: number;
}

/** Results produced elsewhere (worker) for the filter and sort stages. */
export interface PrecomputedStages<TData = unknown> {
  filtered?: RowId[];
  sorted?: RowId[];
  /**
   * Built-in comparator per sorting rule used for `sorted`. The worker resolves `'auto'` from a
   * sample of all rows; when the filtered rows resolve differently, `sorted` is discarded.
   */
  sortedWith?: readonly (string | undefined)[];
  /** Filter parts the worker did not run; applied to `filtered` and `sorted` on the main thread. */
  residual?: (record: RowRecord<TData>) => boolean;
  /** Data version the precomputed stages reflect. */
  dataVersion?: number;
}

interface CacheEntry {
  readonly ids: readonly RowId[];
  readonly visible: ReadonlySet<RowId> | null;
  readonly deps: readonly ColumnId[] | null;
  readonly versions: readonly number[];
  readonly structure: number;
  readonly data: number;
}

export interface PipelineOptions {
  maxCacheEntries: number;
  /** Total ids kept across cache entries. */
  maxCachedIds: number;
}

export interface QueryPlan {
  readonly filter: string;
  readonly sort: string;
  readonly group: string;
  readonly location: 'main' | 'worker' | 'remote';
  readonly cacheHit: { filter: boolean; sort: boolean };
}

/**
 * Query processing: filter → sort → group/aggregate → flatten (expansion, detail rows) → paginate.
 *
 * Each stage result is cached with the column versions it depends on, so a data change only
 * invalidates the stages that read the changed columns. The active query is maintained
 * incrementally when data changes; anything that cannot be patched falls back to a full run.
 */
export class QueryPipeline<TData> {
  state: PipelineState<TData> | null = null;
  private readonly cache: LruCache<CacheEntry>;
  private readonly details = new Map<RowId, DetailNode>();
  private childCache = new Map<RowId, RowId[]>();

  constructor(
    private readonly ctx: EngineContext<TData>,
    options: PipelineOptions,
  ) {
    this.cache = new LruCache<CacheEntry>({
      maxEntries: options.maxCacheEntries,
      maxCost: options.maxCachedIds,
      cost: (entry) => entry.ids.length + 1,
    });
  }

  get cacheStats(): {
    entries: number;
    cost: number;
    hits: number;
    misses: number;
    evictions: number;
  } {
    return {
      entries: this.cache.size,
      cost: this.cache.cost,
      hits: this.cache.hits,
      misses: this.cache.misses,
      evictions: this.cache.evictions,
    };
  }

  clearCache(): void {
    this.cache.clear();
    this.ctx.metrics.data.cache.invalidations += 1;
  }

  /** Static description of how a query would run right now. */
  explain(query: NormalizedQuery<TData>, location: 'main' | 'worker' | 'remote'): QueryPlan {
    const filter = compileFilter(query, this.ctx.columns);
    const filterHit = this.validEntry(`f:${query.filterKey}`) !== undefined;
    const sortHit = this.validEntry(`s:${query.sortKey}`) !== undefined;
    const path = filterHit ? undefined : planAccess(this.ctx, filter);
    const onlyRule = query.sorting.length === 1 ? query.sorting[0] : undefined;
    const sortIndex = onlyRule !== undefined && this.ctx.indexes.sorted(onlyRule.columnId);
    return {
      filter: filter.empty ? 'none' : path === undefined ? 'cache' : describePath(path),
      sort:
        query.sorting.length === 0
          ? 'none'
          : sortHit
            ? 'cache'
            : sortIndex
              ? 'index-or-sort'
              : 'sort',
      group: query.grouping.length === 0 ? 'none' : `group(${query.grouping.join(',')})`,
      location,
      cacheHit: { filter: filterHit, sort: sortHit },
    };
  }

  /**
   * Computes a query, reusing cached or previous stage results where valid. A generator so callers
   * can time-slice long scans (`drain` runs it synchronously).
   */
  *compute(
    query: NormalizedQuery<TData>,
    pre?: PrecomputedStages<TData>,
  ): Generator<void, PipelineState<TData>> {
    const { ctx } = this;
    const previous = this.state;
    const started = now();
    const strategy: string[] = [];
    // Data version the result will reflect. Changes committed while this runs (time-sliced or in a
    // worker) are applied afterwards with `applyChanges`.
    const baseVersion = pre?.dataVersion ?? ctx.versions.data;
    const consistent = () => ctx.versions.data === baseVersion;
    const prune = (ids: readonly RowId[]): readonly RowId[] =>
      consistent() ? ids : ids.filter((id) => ctx.store.has(id));

    // Only expansion / detail / pagination changed: re-flatten or re-slice.
    if (
      previous &&
      previous.dataVersion === ctx.versions.data &&
      previous.query.groupKey === query.groupKey
    ) {
      const view =
        previous.query.key === query.key ||
        (sameShape(previous.query, query) && previous.query.pagination !== query.pagination)
          ? this.paginate(previous.view, query)
          : this.flatten(query, previous.sort, previous.filtered, previous.sorted, previous.groups);
      ctx.metrics.data.queries.incremental += 1;
      return this.commit({ ...previous, query, view, strategy: 'reflatten' }, started, {
        filter: 0,
        sort: 0,
        group: 0,
      });
    }

    ctx.metrics.data.queries.full += 1;
    const filter = compileFilter(query, ctx.columns);
    const t0 = now();
    let filtered: FilterResult;
    const filterEntry = this.validEntry(`f:${query.filterKey}`);
    if (filterEntry) {
      filtered = { ids: filterEntry.ids, visible: filterEntry.visible };
      strategy.push('filter:cache');
      ctx.metrics.data.queries.cacheHits += 1;
    } else if (pre?.filtered) {
      const ids = pre.residual
        ? yield* keepMatching(ctx, pre.filtered, pre.residual)
        : pre.filtered;
      filtered = { ids, visible: null };
      strategy.push(pre.residual ? 'filter:worker+main' : 'filter:worker');
    } else if (
      previous &&
      previous.dataVersion === ctx.versions.data &&
      !ctx.store.hasTree &&
      !previous.filter.empty &&
      isNarrowing(previous.query, query)
    ) {
      filtered = narrowFilter(ctx, filter, previous.filtered);
      strategy.push('filter:narrow');
    } else {
      const path = planAccess(ctx, filter);
      filtered = yield* runFilter(ctx, query, filter, path);
      strategy.push(filter.empty ? 'filter:none' : `filter:${describePath(path)}`);
      if (!filter.empty) ctx.metrics.data.queries.cacheMisses += 1;
    }
    if (!filterEntry && !filter.empty && consistent()) {
      this.store(`f:${query.filterKey}`, filtered.ids, filtered.visible, filter.deps);
    }
    filtered = { ids: prune(filtered.ids), visible: filtered.visible };
    const t1 = now();

    const sort = compileSort(ctx, query.sorting, filtered.ids);
    let sorted: readonly RowId[];
    const sortEntry = sort.empty ? undefined : this.validEntry(`s:${query.sortKey}`);
    if (sort.empty) {
      sorted = filtered.ids;
    } else if (sortEntry) {
      sorted = sortEntry.ids;
      strategy.push('sort:cache');
      ctx.metrics.data.queries.cacheHits += 1;
    } else if (
      pre?.sorted &&
      (pre.sortedWith === undefined ||
        sort.rules.every((rule, i) => rule.builtIn === pre.sortedWith?.[i]))
    ) {
      if (pre.residual) {
        const kept = new Set(filtered.ids);
        sorted = pre.sorted.filter((id) => kept.has(id));
      } else {
        sorted = pre.sorted;
      }
      strategy.push('sort:worker');
    } else {
      const result = yield* runSort(ctx, sort, filtered.ids);
      sorted = result.ids;
      strategy.push(`sort:${result.strategy}`);
    }
    if (!sort.empty && !sortEntry && consistent()) {
      this.store(`s:${query.sortKey}`, sorted, null, unionDeps(filter.deps, sort.deps));
    }
    sorted = prune(sorted);
    const t2 = now();

    const groups =
      query.grouping.length > 0
        ? yield* groupStage({
            ctx,
            query,
            sort,
            ids: sorted,
            previous: previous?.groups ?? undefined,
            remoteAggregates: ctx.remoteAggregates(),
          })
        : null;
    if (groups) strategy.push(`group:${groups.roots.length}`);
    const groupsVersion = ctx.versions.data;
    const t3 = now();

    this.childCache = new Map();
    const view = this.flatten(query, sort, filtered, sorted, groups);
    return this.commit(
      {
        query,
        filter,
        filtered,
        sort,
        sorted,
        groups,
        view,
        strategy: strategy.join(' '),
        dataVersion: baseVersion,
        groupsVersion,
      },
      started,
      { filter: t1 - t0, sort: t2 - t1, group: t3 - t2 },
    );
  }

  /** Brings the active state up to date with a committed change set. */
  applyChanges(changes: ChangeSet<TData>): PipelineState<TData> | null {
    const { ctx } = this;
    const state = this.state;
    if (!state) return null;
    if (changes.isEmpty) return state;
    const started = now();

    const filtered =
      changes.reset || changes.reordered
        ? undefined
        : patchFilter(ctx, state.filter, state.filtered, changes);
    if (!filtered) return drain(this.compute(state.query));

    const t0 = now();
    const { columns } = ctx;
    const touched = new Set<RowId>();
    for (const id of changes.deleted.keys()) touched.add(id);
    for (const id of changes.inserted) touched.add(id);
    for (const [id, update] of changes.updated) {
      if (
        sortTouched(state.sort, columns, update.fields) ||
        filterTouched(state.filter, columns, update.fields)
      ) {
        touched.add(id);
      }
    }

    let sorted: readonly RowId[];
    let strategy: string;
    if (state.sort.empty) {
      sorted = filtered.ids;
      strategy = 'incremental';
    } else if (touched.size === 0) {
      sorted = state.sorted;
      strategy = 'incremental:records';
    } else if (touched.size * 4 > state.sorted.length) {
      sorted = drain(runSort(ctx, state.sort, filtered.ids)).ids;
      strategy = 'incremental:resort';
    } else {
      const kept = without(state.sorted, (id) => touched.has(id));
      const added: RowId[] = [];
      for (const id of touched) {
        const record = ctx.store.get(id);
        if (!record || record.parentId !== null) continue;
        if (state.filter.empty || state.filter.test(record)) added.push(id);
      }
      added.sort((a, b) => state.sort.compareIds(a, b));
      sorted = mergeSorted(kept, added, (a, b) => state.sort.compareIds(a, b));
      strategy = 'incremental:merge';
    }
    const t1 = now();

    const groupsFresh = state.groupsVersion === state.dataVersion;
    const groups =
      state.query.grouping.length > 0
        ? runGroup({
            ctx,
            query: state.query,
            sort: state.sort,
            ids: sorted,
            // Groups that already saw some of these changes cannot take them again as deltas.
            previous: groupsFresh ? (state.groups ?? undefined) : undefined,
            changes: groupsFresh ? changes : undefined,
            affected: touched,
            remoteAggregates: ctx.remoteAggregates(),
          })
        : null;
    const t2 = now();

    if (changes.isStructural || touched.size > 0 || ctx.store.hasTree) this.childCache = new Map();
    for (const id of changes.deleted.keys()) this.details.delete(id);

    let view: ArrayResultView<TData>;
    const recordsOnly =
      !changes.isStructural && touched.size === 0 && !groups && !ctx.store.hasTree;
    if (recordsOnly) {
      const records: RowRecord<TData>[] = [];
      for (const id of changes.updated.keys()) {
        const record = ctx.store.get(id);
        if (record) records.push(record);
      }
      view = state.view.withRecords(records);
    } else {
      view = this.flatten(state.query, state.sort, filtered, sorted, groups);
    }

    if (!state.filter.empty)
      this.store(`f:${state.query.filterKey}`, filtered.ids, filtered.visible, state.filter.deps);
    if (!state.sort.empty)
      this.store(
        `s:${state.query.sortKey}`,
        sorted,
        null,
        unionDeps(state.filter.deps, state.sort.deps),
      );

    ctx.metrics.data.queries.incremental += 1;
    return this.commit(
      {
        ...state,
        filtered,
        sorted,
        groups,
        view,
        strategy,
        dataVersion: ctx.versions.data,
        groupsVersion: ctx.versions.data,
      },
      started,
      { filter: t0 - started, sort: t1 - t0, group: t2 - t1 },
    );
  }

  /** Whether the active result was computed from any of these columns. */
  reads(changed: ReadonlySet<ColumnId>): boolean {
    const { state } = this;
    if (!state) return false;
    const { query, filter, sort } = state;
    // These cover whichever columns are defined, so even a new column can matter.
    if (query.grouping.length > 0) return true;
    if (query.globalFilter && !query.globalFilter.columns) return true;
    if (filter.deps === null) return true;
    for (const id of changed) if (filter.deps.has(id) || sort.deps.has(id)) return true;
    return false;
  }

  /** Expansion state changed outside the query (children loaded, detail loaded). */
  refresh(): PipelineState<TData> | null {
    const state = this.state;
    if (!state) return null;
    this.childCache = new Map();
    const view = this.flatten(state.query, state.sort, state.filtered, state.sorted, state.groups);
    return this.commit({ ...state, view }, now(), { filter: 0, sort: 0, group: 0 });
  }

  reset(): void {
    this.state = null;
    this.childCache = new Map();
    this.details.clear();
  }

  private commit(
    state: PipelineState<TData>,
    started: number,
    timings: { filter: number; sort: number; group: number },
  ): PipelineState<TData> {
    this.state = state;
    const total = now() - started;
    const metrics = this.ctx.metrics.data;
    metrics.queries.lastStrategy = state.strategy;
    metrics.queries.lastTimings = {
      ...timings,
      flatten: Math.max(0, total - timings.filter - timings.sort - timings.group),
      total,
    };
    metrics.cache.entries = this.cache.size;
    metrics.cache.cost = this.cache.cost;
    metrics.cache.evictions = this.cache.evictions;
    metrics.memory.cachedIds = this.cache.cost;
    return state;
  }

  private validEntry(key: string): CacheEntry | undefined {
    const entry = this.cache.get(key);
    if (!entry) return undefined;
    const { versions, columns } = this.ctx;
    const valid =
      entry.structure === versions.structure &&
      (entry.deps === null
        ? entry.data === versions.data
        : entry.deps.every((id, i) => columns.versionOf(id) === entry.versions[i]));
    if (!valid) {
      this.cache.delete(key);
      this.ctx.metrics.data.cache.invalidations += 1;
      return undefined;
    }
    return entry;
  }

  private store(
    key: string,
    ids: readonly RowId[],
    visible: ReadonlySet<RowId> | null,
    deps: ReadonlySet<ColumnId> | null,
  ): void {
    const depList = deps === null ? null : [...deps];
    this.cache.set(key, {
      ids,
      visible,
      deps: depList,
      versions: depList ? depList.map((id) => this.ctx.columns.versionOf(id)) : [],
      structure: this.ctx.versions.structure,
      data: this.ctx.versions.data,
    });
  }

  private paginate(
    view: ArrayResultView<TData>,
    query: NormalizedQuery<TData>,
  ): ArrayResultView<TData> {
    const [start, end] = pageBounds(view.totalCount, query);
    return view.withPage(start, end);
  }

  private flatten(
    query: NormalizedQuery<TData>,
    sort: CompiledSort<TData>,
    filtered: FilterResult,
    sorted: readonly RowId[],
    groups: GroupResult | null,
  ): ArrayResultView<TData> {
    const { store } = this.ctx;
    const entries: OutputEntry<TData>[] = [];
    const depths: number[] = [];
    const expanded = query.expanded;
    const tree = store.hasTree;
    const anyExpanded = expanded === true || Object.keys(expanded).length > 0;

    const pushRow = (id: RowId, depth: number) => {
      const record = store.get(id);
      if (!record) return;
      entries.push(record);
      depths.push(depth);
      if (!anyExpanded || !isExpanded(expanded, id)) return;
      if (query.includeDetailRows && this.ctx.hasDetail(id)) {
        entries.push(this.detailNode(id));
        depths.push(depth + 1);
      }
      if (tree && store.hasChildren(id)) {
        for (const child of this.visibleChildren(id, sort, filtered)) pushRow(child, depth + 1);
      }
    };

    const pushGroup = (node: GroupNode) => {
      entries.push(node);
      depths.push(node.depth);
      if (!isExpanded(expanded, node.id)) return;
      if (node.children) for (const child of node.children) pushGroup(child);
      else for (const id of node.leafIds) pushRow(id, node.depth + 1);
    };

    if (groups) {
      for (const node of groups.roots) pushGroup(node);
    } else if (!anyExpanded) {
      // Fast path: flat rows, nothing expanded.
      for (const id of sorted) {
        const record = store.get(id);
        if (record) {
          entries.push(record);
          depths.push(record.depth);
        }
      }
    } else {
      for (const id of sorted) pushRow(id, 0);
    }

    const [start, end] = pageBounds(entries.length, query);
    return new ArrayResultView(entries, depths, filtered.ids.length, start, end);
  }

  private visibleChildren(
    id: RowId,
    sort: CompiledSort<TData>,
    filtered: FilterResult,
  ): readonly RowId[] {
    let children = this.childCache.get(id);
    if (children) return children;
    const all = this.ctx.store.children(id);
    const visible = filtered.visible;
    children = visible ? all.filter((child) => visible.has(child)) : all.slice();
    if (!sort.empty) children.sort((a, b) => sort.compareIds(a, b));
    this.childCache.set(id, children);
    return children;
  }

  private detailNode(id: RowId): DetailNode {
    let node = this.details.get(id);
    if (!node) {
      node = { kind: 'detail', id: `${String(id)}::detail`, parentId: id };
      this.details.set(id, node);
    }
    return node;
  }
}

function pageBounds<TData>(total: number, query: NormalizedQuery<TData>): [number, number] {
  if (!query.pagination) return [0, total];
  const { pageIndex, pageSize } = query.pagination;
  const start = Math.min(Math.max(0, pageIndex) * Math.max(1, pageSize), total);
  return [start, Math.min(start + Math.max(1, pageSize), total)];
}

function sameShape<TData>(a: NormalizedQuery<TData>, b: NormalizedQuery<TData>): boolean {
  return (
    a.groupKey === b.groupKey &&
    a.includeDetailRows === b.includeDetailRows &&
    JSON.stringify(a.expanded) === JSON.stringify(b.expanded)
  );
}

function unionDeps(
  a: ReadonlySet<ColumnId> | null,
  b: ReadonlySet<ColumnId>,
): ReadonlySet<ColumnId> | null {
  if (a === null) return null;
  return new Set([...a, ...b]);
}

/** Ids (in their given order) whose record passes `test`, time-sliced. */
function* keepMatching<TData>(
  ctx: EngineContext<TData>,
  ids: readonly RowId[],
  test: (record: RowRecord<TData>) => boolean,
): Generator<void, RowId[]> {
  const out: RowId[] = [];
  for (let start = 0; start < ids.length; start += CHUNK_SIZE) {
    const stop = Math.min(start + CHUNK_SIZE, ids.length);
    for (let i = start; i < stop; i += 1) {
      const id = ids[i];
      const record = id === undefined ? undefined : ctx.store.get(id);
      if (record !== undefined && test(record)) out.push(record.id);
    }
    if (stop < ids.length) yield;
  }
  return out;
}

/** Runs a time-sliceable generator to completion synchronously. */
export function drain<T>(generator: Generator<void, T>): T {
  for (;;) {
    const step = generator.next();
    if (step.done) return step.value;
  }
}
