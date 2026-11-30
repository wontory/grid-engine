import type {
  ColumnPayload,
  FromWorkerMessage,
  SerializedSort,
  ToWorkerMessage,
  WorkerMessageEvent,
  WorkerScopeLike,
} from "../execution/protocol";
import { isToWorkerMessage } from "../execution/protocol";
import type { Comparator } from "../query/compare";
import { compareAlphanumeric, compareBasic, compareDatetime, isNil } from "../query/compare";
import { matchGlobal, matchPrepared, prepareFilter } from "../query/operators";

/**
 * Columnar replica of the engine data. Holds only the columns queries need, addressed by slot
 * (the engine's base-order position), and answers filter + sort requests with slot arrays.
 */
class Replica {
  epoch = -1;
  slotCount = 0;
  alive: Uint8Array<ArrayBufferLike> = new Uint8Array(0);
  root: Uint8Array<ArrayBufferLike> = new Uint8Array(0);
  readonly columns = new Map<string, ColumnPayload>();

  reset(message: Extract<ToWorkerMessage, { type: "reset" }>): void {
    this.epoch = message.epoch;
    this.slotCount = message.slotCount;
    this.alive = message.alive;
    this.root = message.root;
    this.columns.clear();
    for (const column of message.columns) this.columns.set(column.id, column);
  }

  addColumns(message: Extract<ToWorkerMessage, { type: "columns" }>): void {
    if (message.epoch !== this.epoch) return;
    for (const column of message.columns) this.columns.set(column.id, column);
  }

  patch(message: Extract<ToWorkerMessage, { type: "patch" }>): void {
    if (message.epoch !== this.epoch) return;
    if (message.slotCount > this.slotCount) this.grow(message.slotCount);
    for (const patch of message.patches) {
      this.alive[patch.slot] = patch.alive ? 1 : 0;
      this.root[patch.slot] = patch.root ? 1 : 0;
      for (const [id, value] of Object.entries(patch.values)) {
        const column = this.columns.get(id);
        if (!column) continue;
        if (column.numeric) {
          column.values[patch.slot] = typeof value === "number" ? value : Number.NaN;
        } else {
          column.values[patch.slot] = value;
        }
      }
    }
  }

  value(columnId: string, slot: number): unknown {
    const column = this.columns.get(columnId);
    if (!column) return undefined;
    if (column.numeric) {
      const n = column.values[slot];
      return n === undefined || Number.isNaN(n) ? undefined : n;
    }
    return column.values[slot];
  }

  query(message: Extract<ToWorkerMessage, { type: "query" }>): {
    filtered: Int32Array;
    sorted: Int32Array;
  } {
    const prepared = message.filters.map((filter) => ({
      columnId: filter.columnId,
      prepared: prepareFilter(filter.operator, filter.value, filter.caseSensitive),
    }));
    const passing: number[] = [];
    const cells: unknown[] = [];
    for (let slot = 0; slot < this.slotCount; slot += 1) {
      if (!this.alive[slot] || !this.root[slot]) continue;
      let ok = true;
      for (const filter of prepared) {
        if (!matchPrepared(filter.prepared, this.value(filter.columnId, slot))) {
          ok = false;
          break;
        }
      }
      if (ok && message.global) {
        cells.length = 0;
        for (const id of message.global.columns) cells.push(this.value(id, slot));
        ok = matchGlobal(cells, message.global.needle, message.global.caseSensitive);
      }
      if (ok) passing.push(slot);
    }
    const filtered = Int32Array.from(passing);
    if (message.sorting.length === 0) return { filtered, sorted: filtered.slice() };
    return { filtered, sorted: this.sort(filtered, message.sorting) };
  }

  private sort(slots: Int32Array, rules: SerializedSort[]): Int32Array {
    const n = slots.length;
    const keyed: SortKeys[] = rules.map((rule) => {
      const keys = new Array<unknown>(n);
      for (let i = 0; i < n; i += 1) {
        const slot = slots[i];
        if (slot === undefined) continue;
        let value = this.value(rule.columnId, slot);
        if (rule.fn === "text" && !isNil(value)) value = String(value).toLowerCase();
        keys[i] = value;
      }
      return { rule, keys, compare: comparatorFor(rule.fn) };
    });
    const order = new Int32Array(n);
    for (let i = 0; i < n; i += 1) order[i] = i;
    const indexes = Array.from(order);
    indexes.sort((i, j) => {
      for (let r = 0; r < keyed.length; r += 1) {
        const sortKeys = keyed[r];
        if (sortKeys === undefined) continue;
        const a = sortKeys.keys[i];
        const b = sortKeys.keys[j];
        const aNil = isNil(a);
        const bNil = isNil(b);
        if (aNil || bNil) {
          if (aNil && bNil) continue;
          return aNil === sortKeys.rule.nilFirst ? -1 : 1;
        }
        const result = sortKeys.compare(a, b);
        if (result !== 0) return sortKeys.rule.desc ? -result : result;
      }
      return i - j;
    });
    const out = new Int32Array(n);
    for (let i = 0; i < n; i += 1) {
      const index = indexes[i];
      const slot = index === undefined ? undefined : slots[index];
      if (slot !== undefined) out[i] = slot;
    }
    return out;
  }

  private grow(size: number): void {
    const alive = new Uint8Array(size);
    alive.set(this.alive);
    this.alive = alive;
    const root = new Uint8Array(size);
    root.set(this.root);
    this.root = root;
    for (const column of this.columns.values()) {
      if (column.numeric) {
        const values = new Float64Array(size).fill(Number.NaN);
        values.set(column.values);
        column.values = values;
      } else {
        column.values.length = size;
      }
    }
    this.slotCount = size;
  }
}

interface SortKeys {
  rule: SerializedSort;
  keys: unknown[];
  compare: Comparator;
}

function comparatorFor(fn: SerializedSort["fn"]): Comparator {
  switch (fn) {
    case "basic":
    case "text":
      return compareBasic;
    case "alphanumeric":
      return compareAlphanumeric;
    case "datetime":
      return compareDatetime;
  }
}

function globalWorkerScope(): WorkerScopeLike {
  const global: unknown = globalThis;
  if (!isWorkerScope(global)) {
    throw new Error("startWorkerRuntime() without a scope must run inside a Web Worker.");
  }
  return global;
}

function isWorkerScope(scope: unknown): scope is WorkerScopeLike {
  return (
    typeof scope === "object" &&
    scope !== null &&
    "postMessage" in scope &&
    typeof scope.postMessage === "function" &&
    "addEventListener" in scope &&
    typeof scope.addEventListener === "function"
  );
}

/**
 * Starts answering engine requests. Inside a Web Worker call it with no argument; the worker's
 * global scope is used. Pass a scope to run the runtime elsewhere (tests, a MessagePort).
 */
export function startWorkerRuntime(given?: WorkerScopeLike): void {
  const scope = given ?? globalWorkerScope();
  const replica = new Replica();
  const cancelled = new Set<string>();
  const queue: Extract<ToWorkerMessage, { type: "query" }>[] = [];
  let scheduled = false;

  const post = (message: FromWorkerMessage, transfer?: Transferable[]) =>
    scope.postMessage(message, transfer);

  const drainQueue = () => {
    scheduled = false;
    for (let message = queue.shift(); message !== undefined; message = queue.shift()) {
      if (cancelled.delete(message.id)) {
        post({ type: "cancelled", id: message.id });
        continue;
      }
      // Only the latest query matters; older ones still queued are superseded.
      if (queue.length > 0) {
        post({ type: "cancelled", id: message.id });
        continue;
      }
      try {
        const started = Date.now();
        const { filtered, sorted } = replica.query(message);
        post(
          {
            type: "result",
            id: message.id,
            epoch: replica.epoch,
            filtered,
            sorted,
            ms: Date.now() - started,
          },
          [filtered.buffer, sorted.buffer],
        );
      } catch (error) {
        post({
          type: "error",
          id: message.id,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
  };

  scope.addEventListener("message", (event: WorkerMessageEvent) => {
    const message = event.data;
    if (!isToWorkerMessage(message)) return;
    switch (message.type) {
      case "reset":
        replica.reset(message);
        break;
      case "columns":
        replica.addColumns(message);
        break;
      case "patch":
        replica.patch(message);
        break;
      case "query":
        queue.push(message);
        if (!scheduled) {
          scheduled = true;
          // Let pending patches and cancels arrive before running.
          setTimeout(drainQueue, 0);
        }
        break;
      case "cancel":
        cancelled.add(message.id);
        break;
    }
  });
}
