import type { ChangeSet } from '../data/changes';
import type { EngineContext } from '../engine/context';
import { cancelledError, GridEngineError } from '../errors';
import { normalizeKey } from '../query/compare';
import type { CompiledFilter, FilterPart } from '../query/filter-stage';
import type { NormalizedQuery } from '../query/normalize';
import type { CompiledSort } from '../query/sort-stage';
import type { RowId } from '../types';
import { now } from '../utils/yield';
import type {
  ColumnPayload,
  SerializedFilter,
  SerializedSort,
  SlotPatch,
  ToWorkerMessage,
  WorkerLike,
  WorkerMessageEvent,
} from './protocol';
import { FIELD_PREFIX, isFromWorkerMessage } from './protocol';

/**
 * How a query splits between the worker and the main thread: the worker runs the serializable
 * filter parts (and the sort, when every rule is serializable); the main thread applies the
 * remaining parts (custom predicates, derived or unsupported columns) to the worker's output and
 * sorts when the worker could not.
 */
export interface WorkerPlan<TData> {
  readonly parts: readonly FilterPart<TData>[];
  readonly residual: readonly FilterPart<TData>[];
  readonly sort: CompiledSort<TData> | undefined;
}

export interface WorkerQueryResult {
  filtered: RowId[];
  /** `undefined` when the plan left sorting to the main thread. */
  sorted: RowId[] | undefined;
  /** Built-in comparator per rule the worker sorted with (`'auto'` was resolved from a sample). */
  sortedWith: readonly (string | undefined)[] | undefined;
  /** Data version the worker computed against; newer changes must still be applied on top. */
  dataVersion: number;
}

interface Pending {
  resolve: (result: WorkerQueryResult) => void;
  /** Comparators the worker sorted with; `undefined` when it did not sort. */
  sortedWith: readonly (string | undefined)[] | undefined;
  reject: (error: unknown) => void;
  epoch: number;
  dataVersion: number;
  started: number;
}

/**
 * Main-thread side of worker execution. Keeps a columnar replica in the worker in sync (reset on
 * slot epoch changes, patches per commit) and runs filter + sort there.
 */
export class WorkerExecutor<TData> {
  private readonly worker: WorkerLike;
  private readonly pending = new Map<string, Pending>();
  private readonly replicaColumns = new Set<string>();
  private readonly numericColumns = new Set<string>();
  /** Columns holding values the replica cannot represent like the main thread (e.g. Dates). */
  private readonly unsupportedColumns = new Set<string>();
  /** Slots of rows deleted by the running commit, for clearing them in the replica. */
  private readonly deletedSlots = new Map<RowId, number>();
  private epoch = -1;
  private contextKey: string | undefined;
  private seq = 0;
  /** Set once the engine was destroyed or the worker failed; nothing runs there any more. */
  private stopped = false;

  constructor(
    private readonly ctx: EngineContext<TData>,
    createWorker: () => WorkerLike,
    private readonly onFailure: (error: GridEngineError) => void,
  ) {
    this.worker = createWorker();
    this.worker.addEventListener('message', this.onMessage);
    this.worker.addEventListener('error', this.onError);
  }

  /** The worker's share of a query, or `undefined` when nothing of it can run there. */
  plan(
    query: NormalizedQuery<TData>,
    filter: CompiledFilter<TData>,
    sort: CompiledSort<TData>,
  ): WorkerPlan<TData> | undefined {
    if (this.stopped || this.ctx.store.hasTree) return undefined;
    const parts: FilterPart<TData>[] = [];
    const residual: FilterPart<TData>[] = [];
    for (const part of filter.parts) {
      const supported =
        part.serializable &&
        (part.kind === 'global'
          ? query.globalFilter !== undefined
          : part.kind === 'custom'
            ? part.worker !== undefined
            : part.operator !== undefined) &&
        (part.kind === 'custom' ||
          (part.deps ?? []).every((id) => !this.unsupportedColumns.has(id)));
      (supported ? parts : residual).push(part);
    }
    const sortInWorker =
      !sort.empty &&
      sort.serializable &&
      sort.rules.every(
        (rule) => rule.custom !== undefined || !this.unsupportedColumns.has(rule.column.id),
      );
    if (parts.length === 0 && !sortInWorker) return undefined;
    return { parts, residual, sort: sortInWorker ? sort : undefined };
  }

  run(
    query: NormalizedQuery<TData>,
    plan: WorkerPlan<TData>,
    signal?: AbortSignal,
  ): Promise<WorkerQueryResult> {
    if (this.stopped)
      return Promise.reject(new GridEngineError('DESTROYED', 'The worker was terminated.'));
    const { store } = this.ctx;
    const needed = new Set<string>();
    for (const part of plan.parts) {
      if (part.worker) for (const field of part.worker.fields) needed.add(FIELD_PREFIX + field);
      else for (const id of part.deps ?? []) needed.add(id);
    }
    for (const rule of plan.sort?.rules ?? []) {
      if (rule.custom) for (const field of rule.custom.fields) needed.add(FIELD_PREFIX + field);
      else needed.add(rule.column.id);
    }

    if (this.epoch !== store.slotEpoch) this.reset(needed);
    else {
      const missing = [...needed].filter((id) => !this.replicaColumns.has(id));
      const payloads = this.payloads(missing);
      if (payloads.length > 0) this.post({ type: 'columns', epoch: this.epoch, columns: payloads });
    }
    const unsupported = [...needed].filter((id) => this.unsupportedColumns.has(id));
    if (unsupported.length > 0) {
      return Promise.reject(
        new GridEngineError(
          'UNSUPPORTED',
          `Columns not supported in the worker: ${unsupported.join(', ')}.`,
        ),
      );
    }

    if (query.context && query.context.key !== this.contextKey) {
      this.contextKey = query.context.key;
      this.post({ type: 'context', value: query.context.value });
    }

    const filters: SerializedFilter[] = [];
    const custom: unknown[] = [];
    let global: Extract<ToWorkerMessage, { type: 'query' }>['global'];
    for (const part of plan.parts) {
      if (part.kind === 'column' && part.columnId && part.operator) {
        filters.push({
          columnId: part.columnId,
          operator: part.operator,
          value: part.source?.value,
          caseSensitive: part.source?.caseSensitive ?? false,
        });
      } else if (part.kind === 'custom' && part.worker) {
        custom.push(part.worker.spec);
      } else if (part.kind === 'global' && query.globalFilter && part.deps) {
        const caseSensitive = query.globalFilter.caseSensitive ?? false;
        global = {
          columns: [...part.deps],
          needle: caseSensitive ? query.globalFilter.value : query.globalFilter.value.toLowerCase(),
          caseSensitive,
        };
      }
    }
    const sorting: SerializedSort[] = (plan.sort?.rules ?? []).map((rule) => ({
      columnId: rule.column.id,
      desc: rule.desc,
      nilFirst: rule.nilFirst,
      nil: rule.nilMode,
      fn: rule.named ? rule.named.name : (rule.builtIn ?? 'basic'),
      ...(rule.named && !rule.custom ? { named: true } : {}),
      ...(rule.custom ? { custom: rule.custom.spec } : {}),
    }));
    const sortedWith = plan.sort?.rules.map((rule) => rule.builtIn);

    this.seq += 1;
    const id = `q${this.seq}`;
    this.ctx.metrics.data.worker.requests += 1;
    return new Promise<WorkerQueryResult>((resolve, reject) => {
      this.pending.set(id, {
        resolve,
        sortedWith,
        reject,
        epoch: this.epoch,
        dataVersion: this.ctx.versions.data,
        started: now(),
      });
      signal?.addEventListener(
        'abort',
        () => {
          if (!this.pending.has(id)) return;
          this.pending.delete(id);
          this.post({ type: 'cancel', id });
          reject(signal.reason ?? cancelledError());
        },
        { once: true },
      );
      this.post({
        type: 'query',
        id,
        epoch: this.epoch,
        filters,
        global,
        sorting,
        ...(custom.length > 0 ? { custom } : {}),
      });
    });
  }

  /** Drops columns whose definition changed; the next query that needs one sends it again. */
  onColumnsChanged(changed: ReadonlySet<string>): void {
    let used = false;
    for (const id of changed) {
      if (this.replicaColumns.delete(id)) used = true;
      this.numericColumns.delete(id);
      this.unsupportedColumns.delete(id);
    }
    if (used) this.rejectPending('A column definition changed while the worker was running.');
  }

  /** Mirrors a committed change set into the replica. */
  onCommit(changes: ChangeSet<TData>): void {
    if (this.stopped || this.epoch === -1) {
      this.forgetSlots();
      return;
    }
    const { store } = this.ctx;
    if (changes.reset || changes.reordered || this.epoch !== store.slotEpoch) {
      this.forgetSlots();
      this.reset(new Set(this.replicaColumns));
      return;
    }
    const patches: SlotPatch[] = [];
    for (const id of changes.deleted.keys()) {
      const slot = this.slotOf(id, true);
      if (slot !== -1) patches.push({ slot, alive: false, root: false, values: {} });
    }
    const touched = new Set<RowId>([...changes.inserted, ...changes.updated.keys()]);
    for (const id of touched) {
      const record = store.get(id);
      if (!record) continue;
      const values: Record<string, unknown> = {};
      for (const columnId of this.replicaColumns) {
        if (columnId.startsWith(FIELD_PREFIX)) {
          values[columnId] = readField(record.data, columnId.slice(FIELD_PREFIX.length));
          continue;
        }
        const original = this.ctx.columns.readValue(this.ctx.columns.get(columnId), record.data);
        if (original instanceof Date) {
          // Later queries on this column run on the main thread; the replica drops it.
          this.unsupportedColumns.add(columnId);
          this.forgetSlots();
          this.reset(new Set(this.replicaColumns));
          return;
        }
        const value = normalizeKey(original);
        if (
          this.numericColumns.has(columnId) &&
          value !== undefined &&
          (value !== null || keepsNull(this.ctx.columns.get(columnId).def)) &&
          typeof value !== 'number'
        ) {
          // The column is stored as Float64Array in the worker; a non-number needs a full resync.
          this.forgetSlots();
          this.reset(new Set(this.replicaColumns));
          return;
        }
        values[columnId] = value;
      }
      patches.push({
        slot: store.position(id),
        alive: true,
        root: record.parentId === null,
        values,
      });
    }
    if (patches.length > 0)
      this.post({ type: 'patch', epoch: this.epoch, slotCount: store.slotCount, patches });
    this.forgetSlots();
  }

  destroy(): void {
    if (this.stopped) return;
    this.stop();
    for (const pending of this.pending.values())
      pending.reject(new GridEngineError('DESTROYED', 'The engine was destroyed.'));
    this.pending.clear();
  }

  private stop(): void {
    this.stopped = true;
    this.worker.removeEventListener('message', this.onMessage);
    this.worker.removeEventListener('error', this.onError);
    this.worker.terminate?.();
  }

  private slotOf(id: RowId, deleted: boolean): number {
    if (!deleted) return this.ctx.store.position(id);
    return this.deletedSlots.get(id) ?? -1;
  }

  /** Must be called before a delete is applied so the replica can clear the slot. */
  rememberSlot(id: RowId): void {
    const position = this.ctx.store.position(id);
    if (position !== -1) this.deletedSlots.set(id, position);
  }

  forgetSlots(): void {
    this.deletedSlots.clear();
  }

  private reset(columns: ReadonlySet<string>): void {
    const { store } = this.ctx;
    this.epoch = store.slotEpoch;
    this.replicaColumns.clear();
    const alive = new Uint8Array(store.slotCount);
    const root = new Uint8Array(store.slotCount);
    for (let slot = 0; slot < store.slotCount; slot += 1) {
      const record = store.recordAtSlot(slot);
      if (record === undefined) continue;
      alive[slot] = 1;
      root[slot] = record.parentId === null ? 1 : 0;
    }
    const payloads = this.payloads([...columns]);
    const transfer: Transferable[] = [alive.buffer, root.buffer];
    for (const payload of payloads)
      if (payload.values instanceof Float64Array) transfer.push(payload.values.buffer);
    this.post(
      {
        type: 'reset',
        epoch: this.epoch,
        slotCount: store.slotCount,
        alive,
        root,
        columns: payloads,
      },
      transfer,
    );
    // Results computed against the previous epoch can no longer be mapped back to ids.
    this.rejectPending('The worker replica was reset.');
  }

  private rejectPending(reason: string): void {
    for (const [id, pending] of this.pending) {
      this.pending.delete(id);
      pending.reject(new GridEngineError('STALE', reason));
    }
  }

  /** Payloads for the columns the replica can hold; registers them as replica columns. */
  private payloads(ids: readonly string[]): ColumnPayload[] {
    const out: ColumnPayload[] = [];
    for (const id of ids) {
      if (this.unsupportedColumns.has(id)) continue;
      const payload = this.payload(id);
      if (!payload) continue;
      this.replicaColumns.add(id);
      out.push(payload);
    }
    return out;
  }

  /** Column values by slot, or `undefined` when the replica cannot represent them. */
  private payload(columnId: string): ColumnPayload | undefined {
    const { store, columns } = this.ctx;
    if (columnId.startsWith(FIELD_PREFIX)) {
      // Raw field values, null and undefined kept apart: custom functions see them as stored.
      const field = columnId.slice(FIELD_PREFIX.length);
      const values = new Array<unknown>(store.slotCount);
      for (let slot = 0; slot < store.slotCount; slot += 1) {
        const record = store.recordAtSlot(slot);
        if (record !== undefined) values[slot] = readField(record.data, field);
      }
      return { id: columnId, numeric: false, values };
    }
    const column = columns.get(columnId);
    const raw = new Array<unknown>(store.slotCount);
    let numeric = true;
    // A numeric replica stores null and undefined alike (NaN); keep them apart when sorts tell them apart.
    const keepNull = keepsNull(column.def);
    for (let slot = 0; slot < store.slotCount; slot += 1) {
      const record = store.recordAtSlot(slot);
      if (record === undefined) continue;
      const original = this.ctx.columns.readValue(column, record.data);
      if (original instanceof Date) {
        // Text filters see String(date) on the main thread but a timestamp in the replica.
        this.unsupportedColumns.add(columnId);
        return undefined;
      }
      const value = normalizeKey(original);
      raw[slot] = value;
      if (value !== undefined && typeof value !== 'number' && (value !== null || keepNull))
        numeric = false;
    }
    if (!numeric) {
      this.numericColumns.delete(columnId);
      return { id: columnId, numeric: false, values: raw };
    }
    this.numericColumns.add(columnId);
    const values = new Float64Array(store.slotCount).fill(Number.NaN);
    for (let slot = 0; slot < raw.length; slot += 1) {
      const value = raw[slot];
      if (typeof value === 'number') values[slot] = value;
    }
    return { id: columnId, numeric: true, values };
  }

  private post(message: ToWorkerMessage, transfer?: Transferable[]): void {
    this.worker.postMessage(message, transfer);
  }

  /** The script did not load, or it threw and its replica can no longer be trusted. */
  private readonly onError = (event: WorkerMessageEvent): void => {
    // A custom worker may call every listener for messages as well.
    if (event.type !== 'error' || this.stopped) return;
    this.stop();
    // Stale queries are answered on the main thread; the failure itself is reported once.
    this.rejectPending('The worker failed.');
    this.onFailure(
      new GridEngineError('WORKER', event.message || 'The worker script could not be loaded.'),
    );
  };

  private readonly onMessage = (event: WorkerMessageEvent): void => {
    const message: unknown = event.data;
    if (!isFromWorkerMessage(message)) return;
    const pending = this.pending.get(message.id);
    if (!pending) return;
    this.pending.delete(message.id);
    if (message.type === 'error') {
      pending.reject(new GridEngineError('WORKER', message.message));
      return;
    }
    if (message.type === 'cancelled') {
      pending.reject(new GridEngineError('STALE', 'The worker skipped a superseded query.'));
      return;
    }
    const { store } = this.ctx;
    if (message.epoch !== store.slotEpoch) {
      this.ctx.metrics.data.worker.staleDiscards += 1;
      pending.reject(
        new GridEngineError('STALE', 'The slot layout changed while the worker was running.'),
      );
      return;
    }
    const toIds = (slots: Int32Array): RowId[] => {
      const out: RowId[] = [];
      for (let i = 0; i < slots.length; i += 1) {
        const slot = slots[i];
        if (slot === undefined) continue;
        const id = store.slotAt(slot);
        if (id !== undefined) out.push(id);
      }
      return out;
    };
    this.ctx.metrics.data.worker.lastLatencyMs = now() - pending.started;
    pending.resolve({
      filtered: toIds(message.filtered),
      sorted: pending.sortedWith ? toIds(message.sorted) : undefined,
      sortedWith: pending.sortedWith,
      dataVersion: pending.dataVersion,
    });
  };
}

function readField(data: unknown, field: string): unknown {
  return typeof data === 'object' && data !== null ? Reflect.get(data, field) : undefined;
}

function keepsNull(def: { sortUndefined?: unknown }): boolean {
  return def.sortUndefined === false;
}
