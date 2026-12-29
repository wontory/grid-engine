import { GridEngineError } from '../errors';
import { FIELD_PREFIX, isToWorkerMessage } from '../execution/protocol';
import type {
  ColumnPayload,
  FromWorkerMessage,
  SerializedSort,
  ToWorkerMessage,
  WorkerMessageEvent,
  WorkerScopeLike,
} from '../execution/protocol';
import { compareAlphanumeric, compareBasic, compareDatetime, isNil } from '../query/compare';
import type { Comparator } from '../query/compare';
import { matchGlobal, matchPrepared, prepareFilter } from '../query/operators';
import type { NamedComparator, SortContext } from '../types';

/** Row data in the worker, rebuilt from the replicated fields. */
export interface WorkerRows {
  /**
   * The replicated top-level fields of the row in `slot` (its base-order position). The same
   * object is returned until the row changes, so it can key caches.
   */
  record(slot: number): Record<string, unknown>;
}

/** A sort key per row and how two keys compare. `undefined` / `null` keys are placed as nil. */
export interface WorkerComparator {
  key(slot: number): unknown;
  compare(a: unknown, b: unknown): number;
  /** `compare` orders for the rule's direction itself (see `NamedComparator.handlesDirection`). */
  handlesDirection?: boolean;
}

/**
 * Turns the specs of custom stages (`CustomFilter.worker`, `EngineColumn.workerSort`) into
 * functions inside the worker. Table adapters provide one for their registered functions.
 */
export interface WorkerExtension {
  /** Receives `EngineQuery.context` whenever its key changes. */
  setContext?(context: unknown): void;
  filter(spec: unknown, rows: WorkerRows): (slot: number) => boolean;
  /** `context.desc` is the rule direction (for comparators that handle it). */
  sort(spec: unknown, rows: WorkerRows, context: SortContext): WorkerComparator;
}

export interface WorkerRuntimeOptions {
  /** Message scope. Defaults to the worker's global scope. */
  scope?: WorkerScopeLike;
  /** Runs custom stages. Without it, queries with custom stages fail and run on the main thread. */
  extension?: WorkerExtension;
  /** Named comparators columns sort with (`EngineColumn.sortingFn`), by name. */
  comparators?: readonly NamedComparator[];
}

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
  private records: (Record<string, unknown> | undefined)[] = [];
  private fields: string[] = [];

  readonly comparators: ReadonlyMap<string, NamedComparator>;

  constructor(
    private readonly extension: WorkerExtension | undefined,
    comparators: readonly NamedComparator[] = [],
  ) {
    this.comparators = new Map(comparators.map((comparator) => [comparator.name, comparator]));
  }

  readonly rows: WorkerRows = {
    record: (slot) => {
      let record = this.records[slot];
      if (record === undefined) {
        record = {};
        for (const field of this.fields) {
          record[field] = this.columns.get(FIELD_PREFIX + field)?.values[slot];
        }
        this.records[slot] = record;
      }
      return record;
    },
  };

  private fieldsChanged(): void {
    this.fields = [];
    for (const id of this.columns.keys())
      if (id.startsWith(FIELD_PREFIX)) this.fields.push(id.slice(FIELD_PREFIX.length));
    this.records = [];
  }

  reset(message: Extract<ToWorkerMessage, { type: 'reset' }>): void {
    this.epoch = message.epoch;
    this.slotCount = message.slotCount;
    this.alive = message.alive;
    this.root = message.root;
    this.columns.clear();
    for (const column of message.columns) this.columns.set(column.id, column);
    this.fieldsChanged();
  }

  addColumns(message: Extract<ToWorkerMessage, { type: 'columns' }>): void {
    if (message.epoch !== this.epoch) return;
    for (const column of message.columns) this.columns.set(column.id, column);
    if (message.columns.some((column) => column.id.startsWith(FIELD_PREFIX))) this.fieldsChanged();
  }

  patch(message: Extract<ToWorkerMessage, { type: 'patch' }>): void {
    if (message.epoch !== this.epoch) return;
    if (message.slotCount > this.slotCount) this.grow(message.slotCount);
    for (const patch of message.patches) {
      this.records[patch.slot] = undefined;
      this.alive[patch.slot] = patch.alive ? 1 : 0;
      this.root[patch.slot] = patch.root ? 1 : 0;
      for (const [id, value] of Object.entries(patch.values)) {
        const column = this.columns.get(id);
        if (!column) continue;
        if (column.numeric) {
          column.values[patch.slot] = typeof value === 'number' ? value : Number.NaN;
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
      const numeric = column.values[slot];
      return numeric === undefined || Number.isNaN(numeric) ? undefined : numeric;
    }
    return column.values[slot];
  }

  query(message: Extract<ToWorkerMessage, { type: 'query' }>): {
    filtered: Int32Array;
    sorted: Int32Array;
  } {
    const prepared = message.filters.map((filter) => ({
      columnId: filter.columnId,
      prepared: prepareFilter(filter.operator, filter.value, filter.caseSensitive),
    }));
    const custom = (message.custom ?? []).map((spec) =>
      this.requireExtension().filter(spec, this.rows),
    );
    const passing: number[] = [];
    const cells: unknown[] = [];
    for (let slot = 0; slot < this.slotCount; slot++) {
      if (!this.alive[slot] || !this.root[slot]) continue;
      let ok = true;
      for (const filter of prepared) {
        if (!matchPrepared(filter.prepared, this.value(filter.columnId, slot))) {
          ok = false;
          break;
        }
      }
      for (let at = 0; ok && at < custom.length; at++) {
        const test = custom[at];
        if (test !== undefined && !test(slot)) ok = false;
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
    const count = slots.length;
    const keyed: SortKeys[] = rules.map((rule) => {
      const keys = new Array<unknown>(count);
      if (rule.custom !== undefined) {
        const comparator = this.requireExtension().sort(rule.custom, this.rows, {
          desc: rule.desc,
        });
        for (let i = 0; i < count; i++) {
          const slot = slots[i];
          if (slot !== undefined) keys[i] = comparator.key(slot);
        }
        return {
          rule,
          keys,
          compare: comparator.compare,
          nil: isNil,
          final: comparator.handlesDirection === true,
        };
      }
      const nil = rule.nil === 'none' ? () => false : isNil;
      const named = rule.named ? this.comparators.get(rule.fn) : undefined;
      if (rule.named && !named)
        throw new GridEngineError(
          'WORKER',
          `Comparator '${rule.fn}' is not registered in the worker.`,
        );
      const toKey = named ? named.key : undefined;
      for (let i = 0; i < count; i++) {
        const slot = slots[i];
        if (slot === undefined) continue;
        let value = this.value(rule.columnId, slot);
        if (rule.fn === 'text' && !rule.named) {
          if (!isNil(value)) value = String(value).toLowerCase();
        } else if (toKey !== undefined && !nil(value)) {
          value = toKey(value);
        }
        keys[i] = value;
      }
      const context = { desc: rule.desc };
      const compare: Comparator = named
        ? (a, b) => named.compare(a, b, context)
        : comparatorFor(rule.fn);
      return { rule, keys, compare, nil, final: named?.handlesDirection === true };
    });
    const order = new Int32Array(count);
    for (let i = 0; i < count; i++) order[i] = i;
    const indexes = Array.from(order);
    indexes.sort((i, j) => {
      for (let rule = 0; rule < keyed.length; rule++) {
        const sortKeys = keyed[rule];
        if (sortKeys === undefined) continue;
        const a = sortKeys.keys[i];
        const b = sortKeys.keys[j];
        const aNil = sortKeys.nil(a);
        const bNil = sortKeys.nil(b);
        if (aNil || bNil) {
          if (aNil && bNil) continue;
          return aNil === sortKeys.rule.nilFirst ? -1 : 1;
        }
        const result = sortKeys.compare(a, b);
        if (result !== 0) return sortKeys.rule.desc && !sortKeys.final ? -result : result;
      }
      return i - j;
    });
    const out = new Int32Array(count);
    for (let i = 0; i < count; i++) {
      const index = indexes[i];
      const slot = index === undefined ? undefined : slots[index];
      if (slot !== undefined) out[i] = slot;
    }
    return out;
  }

  setContext(context: unknown): void {
    this.requireExtension().setContext?.(context);
  }

  private requireExtension(): WorkerExtension {
    if (!this.extension)
      throw new GridEngineError('INVALID_STATE', 'Custom stages need a worker runtime extension.');
    return this.extension;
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
  nil: (value: unknown) => boolean;
  /** The comparator handled the direction itself. */
  final: boolean;
}

function comparatorFor(fn: string): Comparator {
  switch (fn) {
    case 'alphanumeric':
      return compareAlphanumeric;
    case 'datetime':
      return compareDatetime;
    default:
      return compareBasic;
  }
}

function globalWorkerScope(): WorkerScopeLike {
  const global: unknown = globalThis;
  if (!isWorkerScope(global)) {
    throw new GridEngineError(
      'INVALID_STATE',
      'startWorkerRuntime() without a scope must run inside a Web Worker.',
    );
  }
  return global;
}

function isWorkerScope(scope: unknown): scope is WorkerScopeLike {
  return (
    typeof scope === 'object' &&
    scope !== null &&
    'postMessage' in scope &&
    typeof scope.postMessage === 'function' &&
    'addEventListener' in scope &&
    typeof scope.addEventListener === 'function'
  );
}

/**
 * Starts answering engine requests. Inside a Web Worker call it with no argument (or with options
 * only); the worker's global scope is used. Pass a scope to run the runtime elsewhere (tests, a
 * MessagePort), and an extension to run custom stages.
 */
export function startWorkerRuntime(given?: WorkerScopeLike | WorkerRuntimeOptions): void {
  const options: WorkerRuntimeOptions =
    given === undefined ? {} : isWorkerScope(given) ? { scope: given } : given;
  const scope = options.scope ?? globalWorkerScope();
  const replica = new Replica(options.extension, options.comparators);
  const cancelled = new Set<string>();
  const queue: Extract<ToWorkerMessage, { type: 'query' }>[] = [];
  let scheduled = false;

  const post = (message: FromWorkerMessage, transfer?: Transferable[]) =>
    scope.postMessage(message, transfer);

  const drainQueue = () => {
    scheduled = false;
    for (let message = queue.shift(); message !== undefined; message = queue.shift()) {
      if (cancelled.delete(message.id)) {
        post({ type: 'cancelled', id: message.id });
        continue;
      }
      // Only the latest query matters; older ones still queued are superseded.
      if (queue.length > 0) {
        post({ type: 'cancelled', id: message.id });
        continue;
      }
      try {
        const started = Date.now();
        const { filtered, sorted } = replica.query(message);
        post(
          {
            type: 'result',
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
          type: 'error',
          id: message.id,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
  };

  scope.addEventListener('message', (event: WorkerMessageEvent) => {
    const message = event.data;
    if (!isToWorkerMessage(message)) return;
    switch (message.type) {
      case 'reset':
        replica.reset(message);
        break;
      case 'columns':
        replica.addColumns(message);
        break;
      case 'patch':
        replica.patch(message);
        break;
      case 'query':
        queue.push(message);
        if (!scheduled) {
          scheduled = true;
          // Let pending patches and cancels arrive before running.
          setTimeout(drainQueue, 0);
        }
        break;
      case 'cancel':
        cancelled.add(message.id);
        break;
      case 'context':
        try {
          replica.setContext(message.value);
        } catch {
          // A missing or failing extension surfaces with the next query that needs it.
        }
        break;
    }
  });
}
