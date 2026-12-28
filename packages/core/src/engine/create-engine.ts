import type { ColumnAccessor } from '../access/column-accessor';
import { ColumnAccessorImpl } from '../access/column-accessor';
import { RowViewCache } from '../access/row-view';
import { SubscriptionHub } from '../access/subscriptions';
import { ChangeSet } from '../data/changes';
import { ColumnRegistry } from '../data/columns';
import type { RowRecord } from '../data/record';
import { createRecord } from '../data/record';
import { RowStore } from '../data/store';
import { GridEngineError, isAbortLike, isGridEngineError } from '../errors';
import type { WorkerLike } from '../execution/protocol';
import type { SchedulerOptions, TaskPriority } from '../execution/scheduler';
import { Scheduler } from '../execution/scheduler';
import { WorkerExecutor } from '../execution/worker-executor';
import type { DetailOptions, TreeOptions } from '../expansion/expansion-controller';
import { ExpansionController, resolveId } from '../expansion/expansion-controller';
import { IndexManager } from '../index/indexes';
import { compileFilter } from '../query/filter-stage';
import type { NormalizedQuery } from '../query/normalize';
import { isExpanded, normalizeQuery } from '../query/normalize';
import type { PipelineState, PrecomputedStages, QueryPlan } from '../query/pipeline';
import { drain, QueryPipeline } from '../query/pipeline';
import type { OutputEntry, ResultView } from '../query/result';
import { ArrayResultView, EMPTY_VIEW } from '../query/result';
import { compileSort } from '../query/sort-stage';
import type { QuerySplit, RemoteOptions } from '../remote/remote-controller';
import { RemoteController } from '../remote/remote-controller';
import type {
  ChangeEvent,
  ChangeReason,
  ColumnId,
  EngineColumn,
  EngineQuery,
  EngineVersion,
  ExpandedState,
  LoadState,
  QueryState,
  RowId,
  RowView,
} from '../types';
import { now } from '../utils/yield';
import type { EngineContext } from './context';
import type { EngineMetrics } from './metrics';
import { Metrics } from './metrics';

// ---------------------------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------------------------

export interface ExecutionOptions {
  /**
   * Creates the Web Worker used for large filter/sort runs. If it fails to load, the error is
   * reported and queries run on the main thread.
   */
  worker?: () => WorkerLike;
  /** Rows from which worker execution is used. Default 50,000. */
  workerThreshold?: number;
  /** `'sync'` always computes on the main thread synchronously. Default `'auto'`. */
  mode?: 'sync' | 'auto';
  /** Rows from which main-thread runs are time-sliced (async) when no worker is used. Default 200,000. */
  asyncThreshold?: number;
  scheduler?: SchedulerOptions;
}

export interface GridEngineOptions<TData, TDetail = unknown> {
  /** Stable row identity. Defaults to `row.id`. */
  getRowId?: (row: TData, index: number) => RowId;
  data?: readonly TData[];
  columns?: readonly EngineColumn<TData>[];
  query?: EngineQuery<TData>;
  tree?: TreeOptions<TData>;
  detail?: DetailOptions<TData, TDetail>;
  remote?: RemoteOptions<TData>;
  execution?: ExecutionOptions;
  cache?: { maxEntries?: number; maxCachedIds?: number };
  memory?: { maxRows?: number };
  /** What `update`/`delete` do with unknown ids. Default `'throw'`. */
  onMissingRow?: 'throw' | 'ignore';
  onError?: (error: unknown) => void;
}

export interface MutationOptions {
  /** Optimistic concurrency: fail with `MUTATION_CONFLICT` when the row version differs. */
  expectedVersion?: number;
}

export interface DataController<TData> {
  insert(data: TData | readonly TData[], options?: { parentId?: RowId | null }): void;
  update(
    rowId: RowId,
    patch: Partial<TData> | ((row: TData) => TData),
    options?: MutationOptions,
  ): void;
  /** Sets one field of a row. The value is checked against the field's type. */
  setField<K extends keyof TData>(
    rowId: RowId,
    field: K,
    value: TData[K],
    options?: MutationOptions,
  ): void;
  updateMany(
    updates: ReadonlyArray<{ id: RowId; patch: Partial<TData> | ((row: TData) => TData) }>,
  ): void;
  upsert(data: TData | readonly TData[]): void;
  delete(rowId: RowId | readonly RowId[]): void;
  /** Replaces all data. With `diff` (default) unchanged rows keep their identity and caches. */
  replace(data: readonly TData[], options?: { diff?: boolean }): void;
  /** Groups mutations into one commit. If the callback throws, every mutation is rolled back. */
  batch<R>(callback: () => R): R;
  get(rowId: RowId): TData | undefined;
  has(rowId: RowId): boolean;
  /** Maps a string key (table state, DOM attributes) back to the row id, numeric ids included. */
  resolveId(key: string | number): RowId | undefined;
  getVersion(rowId: RowId): number;
  /**
   * Base-order position (storage slot) of a row, `-1` when absent. For flat data it is the index in
   * `getRootData()` until rows are deleted (deletes leave gaps until storage is compacted).
   */
  getPosition(rowId: RowId): number;
  /** Root rows in base order. Stable reference until data changes. */
  getRootData(): readonly TData[];
  /** Loaded children of a row. Stable reference until data changes. */
  getChildren(rowId: RowId): readonly TData[];
  getColumnVersion(columnId: ColumnId): number;
  readonly size: number;
}

export interface QueryResult {
  readonly requestId: string;
  readonly rowCount: number;
  readonly totalCount: number;
  readonly rootCount: number;
  readonly version: number;
  readonly location: 'main' | 'worker' | 'remote';
}

export interface QueryController<TData> {
  /** Applies a query. Small datasets are computed synchronously. */
  set(query: EngineQuery<TData>): string;
  /** Applies a query and resolves when its result is visible. */
  execute(query: EngineQuery<TData>, options?: { priority?: TaskPriority }): Promise<QueryResult>;
  cancel(requestId?: string): void;
  get(): EngineQuery<TData>;
  getState(): QueryState;
  explain(query?: EngineQuery<TData>): QueryPlan;
  /** Rows matching the remote query, when the data source reports it (server pagination). */
  getRemoteTotalCount(): number | undefined;
}

export interface ExecutionController {
  readonly scheduler: Scheduler;
  readonly hasWorker: boolean;
  /** Runs a task through the engine scheduler (priorities, cancellation, time slicing). */
  schedule: Scheduler['schedule'];
  /** Waits until queries, remote requests and loads in flight have settled. */
  whenIdle(): Promise<void>;
}

export interface RowAccessor<TData> {
  getCount(): number;
  /** Rows before pagination. */
  getTotalCount(): number;
  getRootCount(): number;
  getByIndex(index: number): RowView<TData> | undefined;
  getIdAt(index: number): RowId | undefined;
  /**
   * Changes when the sequence of visible row ids changes; value-only updates keep it. Lets
   * consumers keyed by row id (virtualizers) skip re-reading every key.
   */
  getOrderVersion(): number;
  getById(id: RowId): RowView<TData> | undefined;
  getIndexById(id: RowId): number;
  getRange(start: number, end: number): RowView<TData>[];
  /** Remote range mode: loads rows `[start, end)`. No-op otherwise. */
  ensureRange(start: number, end: number): void;
  subscribe(id: RowId, listener: () => void): () => void;
}

export interface CellAccessor {
  getValue(rowId: RowId, columnId: ColumnId): unknown;
  getValueAt(rowIndex: number, columnIndex: number): unknown;
  subscribe(rowId: RowId, columnId: ColumnId, listener: () => void): () => void;
}

export interface EngineSnapshot<TData> {
  readonly version: EngineVersion;
  readonly query: EngineQuery<TData>;
  readonly rowCount: number;
  readonly totalCount: number;
  getByIndex(index: number): RowView<TData> | undefined;
  getIdAt(index: number): RowId | undefined;
  getIndexById(id: RowId): number;
  getValue(index: number, columnId: ColumnId): unknown;
}

export interface ExpansionApi<TDetail> {
  canExpand(id: RowId): boolean;
  hasDetail(id: RowId): boolean;
  getChildrenState(id: RowId): LoadState<number>;
  getDetailState(id: RowId): LoadState<TDetail>;
  loadChildren(id: RowId, options?: { force?: boolean }): Promise<void>;
  loadDetail(id: RowId, options?: { force?: boolean }): Promise<TDetail | undefined>;
  retryChildren(id: RowId): Promise<void>;
  retryDetail(id: RowId): Promise<TDetail | undefined>;
  /** Starts loading what an expanded state needs (when the table owns expansion and rows). */
  sync(expanded: ExpandedState): void;
}

export type EngineEvent = 'change' | 'error';

export interface GridEngine<TData, TDetail = unknown> {
  readonly data: DataController<TData>;
  readonly query: QueryController<TData>;
  readonly execution: ExecutionController;
  readonly expansion: ExpansionApi<TDetail>;
  readonly access: {
    readonly rows: RowAccessor<TData>;
    readonly columns: ColumnAccessor<TData>;
    readonly cells: CellAccessor;
  };
  /** Called after every visible change (data, query result, columns, loading state). */
  subscribe(listener: (event: ChangeEvent) => void): () => void;
  on(event: 'error', listener: (error: unknown) => void): () => void;
  on(event: 'change', listener: (event: ChangeEvent) => void): () => void;
  getVersion(): EngineVersion;
  getSnapshot(): EngineSnapshot<TData>;
  getMetrics(): EngineMetrics;
  getRowId(row: TData, index?: number): RowId;
  /**
   * Runs `fn`; the change events and row / cell notifications it causes are delivered in a
   * microtask instead of synchronously. For work done while a UI framework renders (listeners
   * must not update components during a render).
   */
  deferEvents<R>(fn: () => R): R;
  readonly isDestroyed: boolean;
  destroy(): void;
}

// ---------------------------------------------------------------------------------------------
// Implementation
// ---------------------------------------------------------------------------------------------

interface InFlight<TData> {
  requestId: string;
  changes: ChangeSet<TData>;
  cancel: () => void;
  /** Resolves when the run is over, whatever its outcome. */
  settled: Promise<void>;
}

const noop = (): void => undefined;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readField(value: unknown, key: string): unknown {
  return isRecord(value) ? value[key] : undefined;
}

function isList<T>(value: T | readonly T[]): value is readonly T[] {
  return Array.isArray(value);
}

function toList<T>(value: T | readonly T[]): readonly T[] {
  return isList(value) ? value : [value];
}

const defaultGetRowId = (row: unknown, index: number): RowId => {
  const id = readField(row, 'id');
  if (typeof id === 'string' || typeof id === 'number') return id;
  return index;
};

export function createGridEngine<TData, TDetail = unknown>(
  options: GridEngineOptions<TData, TDetail> = {},
): GridEngine<TData, TDetail> {
  const getRowId: (row: TData, index: number) => RowId = options.getRowId ?? defaultGetRowId;
  const onMissing = options.onMissingRow ?? 'throw';
  const metrics = new Metrics();
  const store = new RowStore<TData>();
  const columns = new ColumnRegistry<TData>(options.columns ?? []);
  const versions = { data: 0, structure: 0, result: 0, columns: 0 };
  const indexes = new IndexManager<TData>({ store, columns });
  indexes.sync();

  let destroyed = false;
  const changeListeners = new Set<(event: ChangeEvent) => void>();
  const errorListeners = new Set<(error: unknown) => void>();
  const lazyChildren = new Set<RowId>();

  let expansion: ExpansionController<TData, TDetail>;
  const ctx: EngineContext<TData> = {
    store,
    columns,
    indexes,
    metrics,
    versions,
    canExpand: (id) => expansion.canExpand(id),
    hasDetail: (id) => expansion.hasDetail(id),
    remoteAggregates: () => remote?.aggregates,
  };

  const pipeline = new QueryPipeline<TData>(ctx, {
    maxCacheEntries: options.cache?.maxEntries ?? 32,
    maxCachedIds: options.cache?.maxCachedIds ?? 5_000_000,
  });
  const subscriptions = new SubscriptionHub<TData>(store, columns, metrics);
  const scheduler = new Scheduler(options.execution?.scheduler);
  const worker = options.execution?.worker
    ? new WorkerExecutor<TData>(ctx, options.execution.worker, (error) => reportError(error))
    : undefined;

  let query: NormalizedQuery<TData> = normalizeQuery(options.query ?? {});
  let localQuery: NormalizedQuery<TData> = query;
  let split: QuerySplit<TData> | undefined;
  let view: ResultView<TData> = EMPTY_VIEW;
  let queryState: QueryState = {
    status: 'idle',
    requestId: undefined,
    location: undefined,
    error: undefined,
  };
  let inflight: InFlight<TData> | undefined;
  let requestSeq = 0;
  /** Changes when a column definition does, so runs started before it can tell. */
  let definitionSeq = 0;
  let remoteLoading = false;

  // Batching
  let batchDepth = 0;
  let pending = new ChangeSet<TData>();
  let undo: Array<() => void> = [];
  let pendingReasons = new Set<ChangeReason>();
  let notifyDepth = 0;
  let deferDepth = 0;
  let deferredChanges: ChangeSet<TData>[] = [];
  let deferredFlush = false;

  const viewCache = new RowViewCache<TData>({
    columns,
    isExpanded: (id) => isExpanded(localQuery.expanded, id),
    canExpand: (id) => expansion.canExpand(id),
  });

  const assertAlive = () => {
    if (destroyed) throw new GridEngineError('DESTROYED', 'The engine was destroyed.');
  };

  const reportError = (error: unknown) => {
    if (errorListeners.size === 0 && !options.onError) {
      console.error(error);
    }
    options.onError?.(error);
    for (const listener of errorListeners) listener(error);
  };

  let cachedVersion: EngineVersion = { ...versions };
  /** Same object until something changes, so it can be used directly as an external-store snapshot. */
  const versionSnapshot = (): EngineVersion => {
    if (
      cachedVersion.data !== versions.data ||
      cachedVersion.structure !== versions.structure ||
      cachedVersion.result !== versions.result ||
      cachedVersion.columns !== versions.columns
    ) {
      cachedVersion = { ...versions };
    }
    return cachedVersion;
  };

  const emit = (reason: ChangeReason) => {
    pendingReasons.add(reason);
    if (notifyDepth > 0 || batchDepth > 0) return;
    flushEmit();
  };

  const flushEmit = () => {
    if (pendingReasons.size === 0 || deferDepth > 0) return;
    const event: ChangeEvent = { reasons: pendingReasons, version: versionSnapshot() };
    pendingReasons = new Set();
    for (const listener of Array.from(changeListeners)) {
      metrics.data.notifications.global += 1;
      listener(event);
    }
  };

  /** Changes only when the sequence of visible row ids changes (not on value-only updates). */
  let orderVersion = 0;
  const sameOrder = (a: ResultView<TData>, b: ResultView<TData>): boolean => {
    if (a.count !== b.count || a.offset !== b.offset) return false;
    if (a instanceof ArrayResultView && b instanceof ArrayResultView && a.layout === b.layout) {
      return true;
    }
    for (let i = 0; i < a.count; i += 1) {
      if (a.entryAt(i)?.id !== b.entryAt(i)?.id) return false;
    }
    return true;
  };
  const setView = (next: ResultView<TData>) => {
    if (next !== view) {
      if (!sameOrder(view, next)) orderVersion += 1;
      view = next;
      versions.result += 1;
    }
  };

  const setQueryState = (next: QueryState) => {
    queryState = next;
  };

  // ------------------------------------------------------------------------- expansion

  const insertRecords = (
    rows: readonly TData[],
    parentId: RowId | null,
    changes: ChangeSet<TData>,
    lazy: boolean,
    indexBase = store.size,
  ) => {
    const parentDepth = parentId === null ? -1 : (store.get(parentId)?.depth ?? -1);
    const visit = (row: TData, index: number, parent: RowId | null, depth: number) => {
      const id = getRowId(row, index);
      if (store.has(id))
        throw new GridEngineError('DUPLICATE_ID', `A row with id "${String(id)}" already exists.`);
      let parentRef = parent;
      let effectiveDepth = depth;
      if (parentRef === null && options.tree?.getParentId) {
        const declared = options.tree.getParentId(row);
        const declaredParent =
          declared === null || declared === undefined ? undefined : store.get(declared);
        if (declared !== null && declared !== undefined && declaredParent !== undefined) {
          parentRef = declared;
          effectiveDepth = declaredParent.depth + 1;
        }
      }
      const record = createRecord(id, row, parentRef, effectiveDepth);
      store.add(record);
      if (lazy) lazyChildren.add(id);
      changes.recordInsert(id);
      undo.push(() => {
        store.remove(id);
        lazyChildren.delete(id);
      });
      const subRows = options.tree?.getSubRows?.(row);
      if (subRows) subRows.forEach((child, i) => visit(child, i, id, effectiveDepth + 1));
    };
    const maxRows = options.memory?.maxRows;
    if (maxRows !== undefined && store.size + rows.length > maxRows) {
      throw new GridEngineError(
        'MEMORY_LIMIT',
        `Inserting ${rows.length} rows exceeds memory.maxRows (${maxRows}).`,
      );
    }
    // getParentId: parents may appear after their children in the input; insert parents first.
    const getParentId = options.tree?.getParentId;
    const ordered = getParentId && parentId === null ? orderParentsFirst(rows, getParentId) : rows;
    ordered.forEach((row, i) => visit(row, indexBase + i, parentId, parentDepth + 1));
  };

  const orderParentsFirst = (
    rows: readonly TData[],
    getParent: (row: TData) => RowId | null | undefined,
  ): readonly TData[] => {
    const byId = new Map<RowId, TData>();
    rows.forEach((row, i) => byId.set(getRowId(row, i), row));
    const out: TData[] = [];
    const placed = new Set<RowId>();
    const place = (row: TData, id: RowId, guard: Set<RowId>) => {
      if (placed.has(id)) return;
      const parent = getParent(row);
      const parentRow = parent === null || parent === undefined ? undefined : byId.get(parent);
      if (
        parent !== null &&
        parent !== undefined &&
        parentRow !== undefined &&
        !guard.has(parent)
      ) {
        guard.add(id);
        place(parentRow, parent, guard);
      }
      placed.add(id);
      out.push(row);
    };
    rows.forEach((row, i) => place(row, getRowId(row, i), new Set()));
    return out;
  };

  const removeRow = (id: RowId, changes: ChangeSet<TData>) => {
    for (const target of store.subtree(id).reverse()) {
      const position = store.position(target);
      worker?.rememberSlot(target);
      const record = store.remove(target);
      if (!record) continue;
      const wasLazy = lazyChildren.delete(target);
      changes.recordDelete(record);
      undo.push(() => {
        store.restore(record, position);
        if (wasLazy) lazyChildren.add(target);
      });
    }
  };

  expansion = new ExpansionController<TData, TDetail>(
    {
      store,
      replaceChildren: (parentId, rows) => {
        mutate(() => {
          for (const child of Array.from(store.children(parentId))) removeRow(child, pending);
          insertRecords(rows, parentId, pending, true);
        });
      },
      refresh: () => {
        if (destroyed) return;
        const state = pipeline.refresh();
        if (state && remote?.mode !== 'range') setView(state.view);
        else versions.result += 1;
        emit('loading');
      },
      onError: reportError,
    },
    options.tree,
    options.detail,
  );

  // ------------------------------------------------------------------------- remote

  const remote = options.remote
    ? new RemoteController<TData>(
        {
          store,
          metrics,
          getRowId,
          replaceData: (rows) => dataController.replace(rows, { diff: true }),
          mergeRows: (rows, evicted, startIndex) => {
            mutate(() => {
              for (const id of evicted) if (store.has(id)) removeRow(id, pending);
              rows.forEach((row, i) => {
                const id = getRowId(row, startIndex + i);
                if (store.has(id)) updateRow(id, () => row, undefined, true);
                else insertRecords([row], null, pending, false, startIndex + i);
              });
            });
          },
          onLoaded: () => {
            if (remote?.mode === 'range') {
              setView(remote.view());
              versions.result += 1;
              emit('remote');
            }
          },
          onStatus: (loading) => {
            remoteLoading = loading;
            setQueryState({
              ...queryState,
              status: loading ? 'running' : inflight ? 'running' : 'idle',
              location: loading ? 'remote' : queryState.location,
            });
            emit('loading');
          },
          onError: (error) => {
            setQueryState({ ...queryState, status: 'error', error });
            reportError(error);
            emit('loading');
          },
        },
        options.remote,
      )
    : undefined;

  // ------------------------------------------------------------------------- commits

  const commit = (changes: ChangeSet<TData>) => {
    if (changes.isEmpty) return;
    const started = now();
    versions.data += 1;
    childDataCache.clear();
    if (changes.isStructural) versions.structure += 1;
    if (changes.reset) columns.bumpAll();
    else if (changes.updated.size > 0) columns.bump(changes.touchedFields());
    indexes.apply(changes);
    worker?.onCommit(changes);
    if (changes.deleted.size > 0) expansion.onRowsDeleted(changes.deleted.keys());
    if (inflight) inflight.changes.merge(changes);
    notifyDepth += 1;
    try {
      if (remote?.mode === 'range') {
        setView(remote.view());
        versions.result += 1;
      } else if (pipeline.state) {
        const state = pipeline.applyChanges(changes);
        if (state) setView(state.view);
      }
      // After the result is updated, so listeners read the new rows.
      if (deferDepth > 0) deferredChanges.push(changes);
      else subscriptions.notify(changes);
      // Compaction moves slot numbers; the worker replica resyncs on its next use.
      store.maybeCompact();
      metrics.data.mutations.commits += 1;
      metrics.data.mutations.rows += changes.size;
      metrics.data.mutations.lastCommitMs = now() - started;
      metrics.data.memory.rows = store.size;
      if (changes.inserted.size > 0) expansion.onRowsInserted(changes.inserted);
      emit('data');
    } finally {
      notifyDepth -= 1;
    }
    flushEmit();
  };

  /** Runs mutations as one commit (joins an outer batch). */
  const mutate = <R>(fn: () => R): R => {
    assertAlive();
    if (batchDepth === 0) store.lockCompaction();
    batchDepth += 1;
    const mark = undo.length;
    let result: R;
    try {
      result = fn();
    } catch (error) {
      batchDepth -= 1;
      try {
        // Undo exactly what this (possibly nested) call did.
        for (let i = undo.length - 1; i >= mark; i -= 1) undo[i]?.();
      } finally {
        undo.length = mark;
        if (batchDepth === 0) {
          undo = [];
          pending = new ChangeSet();
          store.unlockCompaction();
          worker?.forgetSlots();
        } else {
          // The outer batch goes on: the change set can no longer describe the net effect
          // precisely, so its commit recomputes everything from the store.
          pending.reset = true;
        }
      }
      throw error;
    }
    batchDepth -= 1;
    if (batchDepth === 0) {
      const changes = pending;
      pending = new ChangeSet();
      undo = [];
      store.unlockCompaction();
      commit(changes);
      flushEmit();
    }
    return result;
  };

  const shallowDiff = (before: TData, after: TData): Set<string> | null => {
    if (!isRecord(before) || !isRecord(after)) return null;
    const fields = new Set<string>();
    for (const key of Object.keys(after)) {
      if (!Object.is(before[key], after[key])) fields.add(key);
    }
    for (const key of Object.keys(before)) if (!(key in after)) fields.add(key);
    return fields;
  };

  const updateRow = (
    id: RowId,
    patch: Partial<TData> | ((row: TData) => TData),
    mutationOptions: MutationOptions | undefined,
    allowIdChange = false,
  ) => {
    const prev = store.get(id);
    if (!prev) {
      if (onMissing === 'ignore') return;
      throw new GridEngineError('NOT_FOUND', `No row with id "${String(id)}".`);
    }
    if (
      mutationOptions?.expectedVersion !== undefined &&
      mutationOptions.expectedVersion !== prev.version
    ) {
      throw new GridEngineError(
        'MUTATION_CONFLICT',
        `Row "${String(id)}" is at version ${prev.version}, expected ${mutationOptions.expectedVersion}.`,
      );
    }
    let next: TData;
    let fields: Set<string> | null;
    if (typeof patch === 'function') {
      next = patch(prev.data);
      if (next === prev.data) return;
      fields = shallowDiff(prev.data, next);
    } else {
      fields = new Set<string>();
      for (const key of Object.keys(patch)) {
        if (!Object.is(readField(prev.data, key), readField(patch, key))) fields.add(key);
      }
      if (fields.size === 0) return;
      next = { ...prev.data, ...patch };
    }
    if (fields && fields.size === 0) return;
    if (!allowIdChange && getRowId(next, store.position(id)) !== id && options.getRowId) {
      throw new GridEngineError(
        'INVALID_ARGUMENT',
        `An update cannot change the id of row "${String(id)}".`,
      );
    }
    const record: RowRecord<TData> = createRecord(
      id,
      next,
      prev.parentId,
      prev.depth,
      prev.version + 1,
    );
    store.replace(record);
    pending.recordUpdate(prev, fields);
    undo.push(() => store.replace(prev));
  };

  const dataOf = (ids: readonly RowId[]): TData[] => {
    const data: TData[] = [];
    for (const id of ids) {
      const record = store.get(id);
      if (record !== undefined) data.push(record.data);
    }
    return data;
  };

  let rootDataCache: { version: number; data: readonly TData[] } | undefined;
  /** Emptied by every commit. */
  const childDataCache = new Map<RowId, readonly TData[]>();

  const dataController: DataController<TData> = {
    insert: (data, insertOptions) =>
      mutate(() => {
        const rows = toList(data);
        const parentId = insertOptions?.parentId ?? null;
        if (parentId !== null && !store.has(parentId)) {
          throw new GridEngineError('NOT_FOUND', `No parent row with id "${String(parentId)}".`);
        }
        insertRecords(rows, parentId, pending, false);
      }),
    update: (rowId, patch, mutationOptions) =>
      mutate(() => updateRow(rowId, patch, mutationOptions)),
    setField: (rowId, field, value, mutationOptions) =>
      mutate(() =>
        updateRow(
          rowId,
          (row) => {
            const next = { ...row };
            next[field] = value;
            return next;
          },
          mutationOptions,
        ),
      ),
    updateMany: (updates) =>
      mutate(() => {
        for (const { id, patch } of updates) updateRow(id, patch, undefined);
      }),
    upsert: (data) =>
      mutate(() => {
        const rows = toList(data);
        rows.forEach((row, i) => {
          const id = getRowId(row, store.size + i);
          if (store.has(id)) updateRow(id, () => row, undefined);
          else insertRecords([row], null, pending, false);
        });
      }),
    delete: (rowId) =>
      mutate(() => {
        const ids = toList(rowId);
        for (const id of ids) {
          if (!store.has(id)) {
            if (onMissing === 'ignore') continue;
            throw new GridEngineError('NOT_FOUND', `No row with id "${String(id)}".`);
          }
          removeRow(id, pending);
        }
      }),
    replace: (data, replaceOptions) =>
      mutate(() => {
        const diff = replaceOptions?.diff ?? true;
        if (!diff || store.size === 0) {
          const hadRows = store.size > 0;
          if (hadRows) {
            const previous: RowRecord<TData>[] = [];
            for (const id of store.allIds()) {
              const record = store.get(id);
              if (record !== undefined) previous.push(record);
            }
            const previousLazy = new Set(lazyChildren);
            for (const record of previous) pending.recordDelete(record);
            store.clear();
            lazyChildren.clear();
            expansion.clear();
            pending.reset = true;
            undo.push(() => {
              store.clear();
              for (const record of previous) store.add(record);
              lazyChildren.clear();
              for (const id of previousLazy) lazyChildren.add(id);
            });
          }
          insertRecords(data, null, pending, false);
          if (hadRows) pending.reset = true;
          return;
        }
        replaceWithDiff(data);
      }),
    batch: (callback) => mutate(callback),
    get: (rowId) => store.get(rowId)?.data,
    has: (rowId) => store.has(rowId),
    resolveId: (key) =>
      typeof key === 'number' ? (store.has(key) ? key : undefined) : resolveId(store, key),
    getVersion: (rowId) => store.get(rowId)?.version ?? 0,
    getPosition: (rowId) => store.position(rowId),
    getRootData: () => {
      if (batchDepth === 0 && rootDataCache?.version === versions.data) return rootDataCache.data;
      const data = dataOf(store.rootIds());
      // Inside a batch the store holds uncommitted rows under the old version: do not cache.
      if (batchDepth === 0) rootDataCache = { version: versions.data, data };
      return data;
    },
    getChildren: (rowId) => {
      const cached = childDataCache.get(rowId);
      if (batchDepth === 0 && cached) return cached;
      const data = dataOf(store.children(rowId));
      if (batchDepth === 0) childDataCache.set(rowId, data);
      return data;
    },
    getColumnVersion: (columnId) => columns.versionOf(columnId),
    get size() {
      return store.size;
    },
  };

  /** Keyed diff: unchanged rows keep identity; only changed fields invalidate caches. */
  const replaceWithDiff = (data: readonly TData[]) => {
    const provided: Array<{ id: RowId; row: TData; parentId: RowId | null }> = [];
    const collect = (rows: readonly TData[], parentId: RowId | null) => {
      rows.forEach((row) => {
        // Same running index as insert, so index-based ids line up.
        const id = getRowId(row, provided.length);
        let parent = parentId;
        if (parent === null && options.tree?.getParentId)
          parent = options.tree.getParentId(row) ?? null;
        provided.push({ id, row, parentId: parent });
        const subRows = options.tree?.getSubRows?.(row);
        if (subRows) collect(subRows, id);
      });
    };
    collect(data, null);
    const providedIds = new Set(provided.map((entry) => entry.id));
    for (const id of store.allIds()) {
      if (!providedIds.has(id) && !lazyChildren.has(id) && store.has(id)) removeRow(id, pending);
    }
    for (const entry of provided) {
      const existing = store.get(entry.id);
      if (!existing) {
        insertRecords(
          [entry.row],
          entry.parentId !== null && store.has(entry.parentId) ? entry.parentId : null,
          pending,
          false,
        );
        continue;
      }
      const parent = entry.parentId !== null && store.has(entry.parentId) ? entry.parentId : null;
      if (existing.parentId !== parent) {
        // Moved to another parent: re-insert under the new one (its subtree follows from `provided`).
        removeRow(entry.id, pending);
        insertRecords([entry.row], parent, pending, false);
        continue;
      }
      if (existing.data !== entry.row) updateRow(entry.id, () => entry.row, undefined, true);
    }
    // Rewrite the base order when the provided order differs (lazy children follow their parent).
    const current = store.allIds().filter((id) => providedIds.has(id));
    let same = current.length === provided.length;
    for (let i = 0; same && i < current.length; i += 1)
      if (current[i] !== provided[i]?.id) same = false;
    if (!same) {
      const order: RowId[] = [];
      const placed = new Set<RowId>();
      const placeLazy = (id: RowId) => {
        for (const child of store.children(id)) {
          if (!lazyChildren.has(child) || placed.has(child)) continue;
          placed.add(child);
          order.push(child);
          placeLazy(child);
        }
      };
      for (const entry of provided) {
        if (placed.has(entry.id) || !store.has(entry.id)) continue;
        placed.add(entry.id);
        order.push(entry.id);
        placeLazy(entry.id);
      }
      for (const id of store.allIds()) if (!placed.has(id)) order.push(id);
      const previousOrder = store.allIds();
      store.reorder(order);
      pending.reordered = true;
      undo.push(() => store.reorder(previousOrder));
    }
  };

  // ------------------------------------------------------------------------- queries

  const nextRequestId = () => {
    requestSeq += 1;
    return `query-${requestSeq}`;
  };

  const chooseLocation = (target: NormalizedQuery<TData>): 'sync' | 'async' | 'worker' => {
    const mode = options.execution?.mode ?? 'auto';
    if (mode === 'sync' || target.location === 'main') {
      return 'sync';
    }
    const reusable =
      pipeline.state !== null &&
      pipeline.state.dataVersion === versions.data &&
      pipeline.state.query.groupKey === target.groupKey;
    if (reusable) return 'sync';
    // Nothing to filter, sort or group: the result is the base order, cheap enough to do now.
    if (!target.hasFilter && target.sorting.length === 0 && target.grouping.length === 0)
      return 'sync';
    const size = store.size;
    if (
      worker &&
      (target.location === 'worker' || size >= (options.execution?.workerThreshold ?? 50_000))
    ) {
      const filter = compileFilter(target, columns);
      const sort = compileSort(ctx, target.sorting, []);
      if (worker.plan(target, filter, sort)) return 'worker';
    }
    if (size >= (options.execution?.asyncThreshold ?? 200_000) && target.location !== 'worker')
      return 'async';
    return 'sync';
  };

  const finishState = (state: PipelineState<TData>, changes: ChangeSet<TData> | undefined) => {
    let next: PipelineState<TData> | null = state;
    if (state.dataVersion !== versions.data && changes) next = pipeline.applyChanges(changes);
    if (next) setView(next.view);
  };

  const failQuery = (requestId: string, error: unknown): GridEngineError => {
    const wrapped = new GridEngineError('QUERY', 'The query failed.', { cause: error });
    setQueryState({ status: 'error', requestId, location: 'main', error: wrapped });
    reportError(wrapped);
    emit('query');
    return wrapped;
  };

  const runQuery = (
    next: NormalizedQuery<TData>,
    priority: TaskPriority = 'user-blocking',
  ): { requestId: string; promise: Promise<QueryResult> } => {
    assertAlive();
    const requestId = nextRequestId();
    query = next;
    if (inflight) {
      inflight.cancel();
      inflight = undefined;
    }

    if (remote) {
      split = remote.split(next);
      localQuery = split.local;
      remote.sync(split);
    } else {
      localQuery = next;
    }
    expansion.sync(next.expanded);

    const result = (location: QueryResult['location']): QueryResult => ({
      requestId,
      rowCount: view.count,
      totalCount: view.totalCount,
      rootCount: view.rootCount,
      version: versions.result,
      location,
    });

    if (remote?.mode === 'range') {
      setView(remote.view());
      setQueryState({
        status: remoteLoading ? 'running' : 'idle',
        requestId,
        location: 'remote',
        error: undefined,
      });
      emit('query');
      return { requestId, promise: remote.whenIdle().then(() => result('remote')) };
    }

    const location = chooseLocation(localQuery);
    if (location === 'sync') {
      try {
        const state = drain(pipeline.compute(localQuery));
        setView(state.view);
        setQueryState({
          status: remoteLoading ? 'running' : 'idle',
          requestId,
          location: remote ? 'remote' : 'main',
          error: undefined,
        });
        emit('query');
        return { requestId, promise: Promise.resolve(result(remote ? 'remote' : 'main')) };
      } catch (error) {
        return { requestId, promise: Promise.reject(failQuery(requestId, error)) };
      }
    }

    const changes = new ChangeSet<TData>();
    // Commits from now on are collected in `changes` and replayed onto the result, so the run must
    // treat this version as its base even if it starts a tick later.
    const startVersion = versions.data;
    const startDefinitions = definitionSeq;
    const target = localQuery;
    let task: { cancel(): void; promise: Promise<PipelineState<TData>> };
    if (location === 'worker' && worker !== undefined) {
      const controller = new AbortController();
      const filter = compileFilter(target, columns);
      const sort = compileSort(ctx, target.sorting, store.rootIds().slice(0, 64));
      metrics.data.queries.worker += 1;
      let followUp: { cancel(): void } | undefined;
      const plan = worker.plan(target, filter, sort);
      const run = plan
        ? worker.run(target, plan, controller.signal)
        : Promise.reject(new GridEngineError('STALE', 'The query no longer fits the worker.'));
      const residual = plan && plan.residual.length > 0 ? plan.residual : undefined;
      const promise = run.then((result) => {
        const pre: PrecomputedStages<TData> = {
          filtered: result.filtered,
          dataVersion: result.dataVersion,
        };
        if (result.sorted) {
          pre.sorted = result.sorted;
          if (result.sortedWith) pre.sortedWith = result.sortedWith;
        }
        if (residual) pre.residual = (record) => residual.every((part) => part.test(record));
        // Grouping and flattening run on the main thread, time-sliced like any large run.
        const scheduled = scheduler.schedule(
          (taskCtx) => Scheduler.drive(pipeline.compute(target, pre), taskCtx),
          {
            key: 'query',
            priority,
          },
        );
        followUp = scheduled;
        return scheduled.promise;
      });
      task = {
        cancel: () => {
          controller.abort();
          followUp?.cancel();
        },
        promise,
      };
    } else {
      const scheduled = scheduler.schedule(
        (taskCtx) =>
          Scheduler.drive(pipeline.compute(target, { dataVersion: startVersion }), taskCtx),
        {
          key: 'query',
          priority,
        },
      );
      task = { cancel: scheduled.cancel, promise: scheduled.promise };
    }
    let settle = noop;
    const settled = new Promise<void>((resolve) => {
      settle = resolve;
    });
    inflight = { requestId, changes, cancel: task.cancel, settled };
    setQueryState({
      status: 'running',
      requestId,
      location: location === 'worker' ? 'worker' : 'main',
      error: undefined,
    });
    emit('loading');

    const promise = task.promise.then(
      (state) => {
        if (inflight?.requestId !== requestId)
          throw new GridEngineError('STALE', 'A newer query replaced this one.');
        inflight = undefined;
        if (definitionSeq === startDefinitions) finishState(state, changes);
        else {
          // Part of the run read columns by their old definition.
          pipeline.reset();
          pipeline.clearCache();
          setView(drain(pipeline.compute(target)).view);
        }
        setQueryState({
          status: remoteLoading ? 'running' : 'idle',
          requestId,
          location: location === 'worker' ? 'worker' : 'main',
          error: undefined,
        });
        emit('query');
        return result(location === 'worker' ? 'worker' : 'main');
      },
      (error: unknown) => {
        if (inflight?.requestId === requestId) {
          inflight = undefined;
          // A worker run rejected as stale (replica reset, slot layout changed) or failed is still
          // the current request: answer it on the main thread instead of dropping it.
          const workerStale = location === 'worker' && isGridEngineError(error, 'STALE');
          if (!isAbortLike(error) || workerStale) {
            if (location === 'worker') {
              try {
                setView(drain(pipeline.compute(target)).view);
              } catch (cause) {
                throw failQuery(requestId, cause);
              }
              setQueryState({ status: 'idle', requestId, location: 'main', error: undefined });
              emit('query');
              if (!workerStale) reportError(error);
              return result('main');
            }
            throw failQuery(requestId, error);
          }
        }
        throw error;
      },
    );
    promise.then(settle, settle);
    return { requestId, promise };
  };

  const queryController: QueryController<TData> = {
    set: (next) => runQuery(normalizeQuery(next)).requestId,
    execute: (next, executeOptions) =>
      runQuery(normalizeQuery(next), executeOptions?.priority).promise,
    cancel: (requestId) => {
      if (inflight && (requestId === undefined || inflight.requestId === requestId)) {
        inflight.cancel();
        inflight = undefined;
        setQueryState({ ...queryState, status: 'idle' });
        emit('loading');
      }
    },
    get: () => query.raw,
    getState: () => queryState,
    explain: (next) => {
      const normalized = next ? normalizeQuery(next) : localQuery;
      const location = chooseLocation(normalized);
      return pipeline.explain(
        normalized,
        remote ? 'remote' : location === 'worker' ? 'worker' : 'main',
      );
    },
    getRemoteTotalCount: () => remote?.totalCount,
  };

  // ------------------------------------------------------------------------- access

  const viewAt = (index: number): RowView<TData> | undefined => {
    const entry = view.entryAt(index);
    if (!entry) return undefined;
    return viewCache.get(entry, index, view.depthAt(index));
  };

  const rows: RowAccessor<TData> = {
    getCount: () => view.count,
    getTotalCount: () => view.totalCount,
    getRootCount: () => view.rootCount,
    getByIndex: viewAt,
    getIdAt: (index) => view.entryAt(index)?.id,
    getOrderVersion: () => orderVersion,
    getById: (id) => {
      const index = view.indexOf(id);
      if (index !== -1) return viewAt(index);
      const record = store.get(id);
      return record ? viewCache.get(record, -1, record.depth) : undefined;
    },
    getIndexById: (id) => view.indexOf(id),
    getRange: (start, end) => {
      const out: RowView<TData>[] = [];
      for (let i = Math.max(0, start); i < Math.min(end, view.count); i += 1) {
        const row = viewAt(i);
        if (row !== undefined) out.push(row);
      }
      return out;
    },
    ensureRange: (start, end) => remote?.ensureRange(start, end),
    subscribe: (id, listener) => subscriptions.subscribeRow(id, listener),
  };

  const columnAccessor = new ColumnAccessorImpl<TData>(
    columns,
    (changed) => {
      versions.columns += 1;
      indexes.sync(changed);
      if (changed.size > 0) {
        definitionSeq += 1;
        worker?.onColumnsChanged(changed);
        pipeline.clearCache();
        if (pipeline.reads(changed)) {
          pipeline.reset();
          setView(drain(pipeline.compute(localQuery)).view);
        }
      }
      emit('columns');
    },
    () => {
      versions.columns += 1;
      emit('columns');
    },
  );

  const cellValue = (entry: OutputEntry<TData> | undefined, columnId: ColumnId): unknown => {
    if (!entry) return undefined;
    if (entry.kind === 'data') return columns.getValue(entry, columnId);
    if (entry.kind === 'group')
      return columnId === entry.columnId ? entry.value : entry.aggregates[columnId];
    return undefined;
  };

  const cells: CellAccessor = {
    getValue: (rowId, columnId) => {
      const record = store.get(rowId);
      if (record) return columns.getValue(record, columnId);
      const index = view.indexOf(rowId);
      return index === -1 ? undefined : cellValue(view.entryAt(index), columnId);
    },
    getValueAt: (rowIndex, columnIndex) => {
      const column = columnAccessor.getByIndex(columnIndex);
      if (!column) return undefined;
      return cellValue(view.entryAt(rowIndex), column.id);
    },
    subscribe: (rowId, columnId, listener) =>
      subscriptions.subscribeCell(rowId, columnId, listener),
  };

  // ------------------------------------------------------------------------- snapshot

  let snapshot: EngineSnapshot<TData> | undefined;
  let snapshotVersion = -1;
  const getSnapshot = (): EngineSnapshot<TData> => {
    if (snapshot && snapshotVersion === versions.result + versions.columns * 1e9) return snapshot;
    const frozenView = view;
    const frozenQuery = query.raw;
    const version = versionSnapshot();
    const at = (index: number) => {
      const entry = frozenView.entryAt(index);
      return entry ? viewCache.get(entry, index, frozenView.depthAt(index)) : undefined;
    };
    snapshot = {
      version,
      query: frozenQuery,
      rowCount: frozenView.count,
      totalCount: frozenView.totalCount,
      getByIndex: at,
      getIdAt: (index) => frozenView.entryAt(index)?.id,
      getIndexById: (id) => frozenView.indexOf(id),
      getValue: (index, columnId) => cellValue(frozenView.entryAt(index), columnId),
    };
    snapshotVersion = versions.result + versions.columns * 1e9;
    return snapshot;
  };

  // ------------------------------------------------------------------------- engine

  function on(event: 'error', listener: (error: unknown) => void): () => void;
  function on(event: 'change', listener: (event: ChangeEvent) => void): () => void;
  function on(
    ...args: ['error', (error: unknown) => void] | ['change', (event: ChangeEvent) => void]
  ): () => void {
    const [event, listener] = args;
    if (event === 'error') {
      errorListeners.add(listener);
      return () => errorListeners.delete(listener);
    }
    changeListeners.add(listener);
    return () => changeListeners.delete(listener);
  }

  const engine: GridEngine<TData, TDetail> = {
    data: dataController,
    query: queryController,
    execution: {
      scheduler,
      hasWorker: worker !== undefined,
      schedule: (run, scheduleOptions) => scheduler.schedule(run, scheduleOptions),
      whenIdle: async () => {
        for (let i = 0; i < 100; i += 1) {
          const running = inflight;
          if (remote) await remote.whenIdle();
          if (running) await running.settled;
          if (!inflight && !remote?.loading) return;
        }
      },
    },
    expansion: {
      canExpand: (id) => expansion.canExpand(id),
      hasDetail: (id) => expansion.hasDetail(id),
      getChildrenState: (id) => expansion.getChildrenState(id),
      getDetailState: (id) => expansion.getDetailState(id),
      loadChildren: (id, loadOptions) => expansion.loadChildren(id, loadOptions),
      loadDetail: (id, loadOptions) => expansion.loadDetail(id, loadOptions),
      retryChildren: (id) => expansion.retryChildren(id),
      retryDetail: (id) => expansion.retryDetail(id),
      sync: (expanded) => expansion.sync(expanded),
    },
    access: { rows, columns: columnAccessor, cells },
    subscribe: (listener) => {
      changeListeners.add(listener);
      return () => changeListeners.delete(listener);
    },
    on,
    getVersion: versionSnapshot,
    getSnapshot,
    getMetrics: () => {
      metrics.data.memory.rows = store.size;
      metrics.data.memory.indexedColumns = new Set(
        indexes.describe().map((entry) => entry.columnId),
      ).size;
      return metrics.snapshot();
    },
    getRowId: (row, index = 0) => getRowId(row, index),
    deferEvents: (fn) => {
      deferDepth += 1;
      try {
        return fn();
      } finally {
        deferDepth -= 1;
        if (
          deferDepth === 0 &&
          !deferredFlush &&
          (pendingReasons.size > 0 || deferredChanges.length > 0)
        ) {
          deferredFlush = true;
          queueMicrotask(() => {
            deferredFlush = false;
            if (destroyed) return;
            const changes = deferredChanges;
            deferredChanges = [];
            for (const change of changes) subscriptions.notify(change);
            flushEmit();
          });
        }
      }
    },
    get isDestroyed() {
      return destroyed;
    },
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      inflight?.cancel();
      inflight = undefined;
      scheduler.destroy();
      worker?.destroy();
      remote?.destroy();
      expansion.destroy();
      subscriptions.clear();
      pipeline.reset();
      pipeline.clearCache();
      store.clear();
      changeListeners.clear();
      errorListeners.clear();
      viewCache.clear();
      view = EMPTY_VIEW;
    },
  };

  // ------------------------------------------------------------------------- init

  const initialData = options.data;
  if (initialData && initialData.length > 0) {
    mutate(() => insertRecords(initialData, null, pending, false));
  }
  runQuery(query);
  return engine;
}
