import type { ChangeSet } from "../data/changes";
import type { EngineContext } from "../engine/context";
import { GridEngineError, cancelledError } from "../errors";
import { normalizeKey } from "../query/compare";
import type { CompiledFilter } from "../query/filter-stage";
import type { NormalizedQuery } from "../query/normalize";
import type { CompiledSort } from "../query/sort-stage";
import type { RowId } from "../types";
import { now } from "../utils/yield";
import type {
  ColumnPayload,
  SerializedFilter,
  SerializedSort,
  SlotPatch,
  ToWorkerMessage,
  WorkerLike,
  WorkerMessageEvent,
} from "./protocol";
import { isFromWorkerMessage } from "./protocol";

export interface WorkerQueryResult {
  filtered: RowId[];
  sorted: RowId[];
  /** Data version the worker computed against; newer changes must still be applied on top. */
  dataVersion: number;
}

interface Pending {
  resolve: (result: WorkerQueryResult) => void;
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
  private epoch = -1;
  private seq = 0;
  private destroyed = false;

  constructor(
    private readonly ctx: EngineContext<TData>,
    createWorker: () => WorkerLike,
  ) {
    this.worker = createWorker();
    this.worker.addEventListener("message", this.onMessage);
  }

  /** Whether a query can run in the worker. */
  canRun(
    query: NormalizedQuery<TData>,
    filter: CompiledFilter<TData>,
    sort: CompiledSort<TData>,
  ): boolean {
    for (const part of filter.parts) {
      for (const id of part.deps ?? []) if (this.unsupportedColumns.has(id)) return false;
    }
    for (const rule of sort.rules) if (this.unsupportedColumns.has(rule.column.id)) return false;
    return (
      !this.destroyed &&
      !this.ctx.store.hasTree &&
      query.customFilters.length === 0 &&
      filter.serializable &&
      sort.serializable
    );
  }

  run(
    query: NormalizedQuery<TData>,
    filter: CompiledFilter<TData>,
    sort: CompiledSort<TData>,
    signal?: AbortSignal,
  ): Promise<WorkerQueryResult> {
    if (this.destroyed)
      return Promise.reject(new GridEngineError("DESTROYED", "The worker was terminated."));
    const { store } = this.ctx;
    const needed = new Set<string>();
    for (const part of filter.parts) for (const id of part.deps ?? []) needed.add(id);
    for (const rule of sort.rules) needed.add(rule.column.id);

    if (this.epoch !== store.slotEpoch) this.reset(needed);
    else {
      const missing = [...needed].filter((id) => !this.replicaColumns.has(id));
      const payloads = this.payloads(missing);
      if (payloads.length > 0) this.post({ type: "columns", epoch: this.epoch, columns: payloads });
    }
    const unsupported = [...needed].filter((id) => this.unsupportedColumns.has(id));
    if (unsupported.length > 0) {
      return Promise.reject(
        new GridEngineError(
          "UNSUPPORTED",
          `Columns not supported in the worker: ${unsupported.join(", ")}.`,
        ),
      );
    }

    const filters: SerializedFilter[] = [];
    let global: Extract<ToWorkerMessage, { type: "query" }>["global"];
    for (const part of filter.parts) {
      if (part.kind === "column" && part.columnId && part.operator) {
        filters.push({
          columnId: part.columnId,
          operator: part.operator,
          value: part.source?.value,
          caseSensitive: part.source?.caseSensitive ?? false,
        });
      } else if (part.kind === "global" && query.globalFilter && part.deps) {
        const caseSensitive = query.globalFilter.caseSensitive ?? false;
        global = {
          columns: [...part.deps],
          needle: caseSensitive ? query.globalFilter.value : query.globalFilter.value.toLowerCase(),
          caseSensitive,
        };
      }
    }
    const sorting: SerializedSort[] = sort.rules.map((rule) => ({
      columnId: rule.column.id,
      desc: rule.desc,
      nilFirst: rule.nilFirst,
      fn: rule.builtIn ?? "basic",
    }));

    this.seq += 1;
    const id = `q${this.seq}`;
    this.ctx.metrics.data.worker.requests += 1;
    return new Promise<WorkerQueryResult>((resolve, reject) => {
      this.pending.set(id, {
        resolve,
        reject,
        epoch: this.epoch,
        dataVersion: this.ctx.versions.data,
        started: now(),
      });
      signal?.addEventListener(
        "abort",
        () => {
          if (!this.pending.has(id)) return;
          this.pending.delete(id);
          this.post({ type: "cancel", id });
          reject(signal.reason ?? cancelledError());
        },
        { once: true },
      );
      this.post({ type: "query", id, epoch: this.epoch, filters, global, sorting });
    });
  }

  /** Mirrors a committed change set into the replica. */
  onCommit(changes: ChangeSet<TData>): void {
    if (this.destroyed || this.epoch === -1) return;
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
          value !== null &&
          typeof value !== "number"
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
      this.post({ type: "patch", epoch: this.epoch, slotCount: store.slotCount, patches });
    this.forgetSlots();
  }

  destroy(): void {
    this.destroyed = true;
    for (const pending of this.pending.values())
      pending.reject(new GridEngineError("DESTROYED", "The engine was destroyed."));
    this.pending.clear();
    this.worker.removeEventListener("message", this.onMessage);
    this.worker.terminate?.();
  }

  private readonly deletedSlots = new Map<RowId, number>();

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
        type: "reset",
        epoch: this.epoch,
        slotCount: store.slotCount,
        alive,
        root,
        columns: payloads,
      },
      transfer,
    );
    // Results computed against the previous epoch can no longer be mapped back to ids.
    for (const [id, pending] of this.pending) {
      this.pending.delete(id);
      pending.reject(new GridEngineError("STALE", "The worker replica was reset."));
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
    const column = columns.get(columnId);
    const raw = new Array<unknown>(store.slotCount);
    let numeric = true;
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
      if (value !== undefined && value !== null && typeof value !== "number") numeric = false;
    }
    if (!numeric) {
      this.numericColumns.delete(columnId);
      return { id: columnId, numeric: false, values: raw };
    }
    this.numericColumns.add(columnId);
    const values = new Float64Array(store.slotCount).fill(Number.NaN);
    for (let slot = 0; slot < raw.length; slot += 1) {
      const value = raw[slot];
      if (typeof value === "number") values[slot] = value;
    }
    return { id: columnId, numeric: true, values };
  }

  private post(message: ToWorkerMessage, transfer?: Transferable[]): void {
    this.worker.postMessage(message, transfer);
  }

  private readonly onMessage = (event: WorkerMessageEvent): void => {
    const message: unknown = event.data;
    if (!isFromWorkerMessage(message)) return;
    const pending = this.pending.get(message.id);
    if (!pending) return;
    this.pending.delete(message.id);
    if (message.type === "error") {
      pending.reject(new GridEngineError("WORKER", message.message));
      return;
    }
    if (message.type === "cancelled") {
      pending.reject(new GridEngineError("STALE", "The worker skipped a superseded query."));
      return;
    }
    const { store } = this.ctx;
    if (message.epoch !== store.slotEpoch) {
      this.ctx.metrics.data.worker.staleDiscards += 1;
      pending.reject(
        new GridEngineError("STALE", "The slot layout changed while the worker was running."),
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
      sorted: toIds(message.sorted),
      dataVersion: pending.dataVersion,
    });
  };
}
