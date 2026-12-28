import type { SerializableSortingFn } from '../query/sort-stage';
import type { FilterOperator } from '../types';

/** Column values stored by slot. Numeric columns use `Float64Array` (NaN = nil) and are transferred. */
export type ColumnPayload =
  | { id: string; numeric: true; values: Float64Array }
  | { id: string; numeric: false; values: unknown[] };

export interface SerializedFilter {
  columnId: string;
  operator: FilterOperator;
  value: unknown;
  caseSensitive: boolean;
}

export interface SerializedSort {
  columnId: string;
  desc: boolean;
  nilFirst: boolean;
  /** `'none'` with `sortUndefined: false`: nil values go to the comparator. */
  nil: 'nullish' | 'none';
  /** Built-in comparator, or the name of a registered `NamedComparator` (with `named`). */
  fn: SerializableSortingFn | string;
  named?: boolean;
  /** Spec of a custom comparator, compiled by the runtime extension (`fn` is then ignored). */
  custom?: unknown;
}

/** Replica column id of a raw top-level row field (read by custom functions). */
export const FIELD_PREFIX = '@field:';

export interface SlotPatch {
  slot: number;
  alive: boolean;
  root: boolean;
  values: Record<string, unknown>;
}

export type ToWorkerMessage =
  | {
      type: 'reset';
      epoch: number;
      slotCount: number;
      alive: Uint8Array;
      root: Uint8Array;
      columns: ColumnPayload[];
    }
  | { type: 'columns'; epoch: number; columns: ColumnPayload[] }
  | { type: 'patch'; epoch: number; slotCount: number; patches: SlotPatch[] }
  | {
      type: 'query';
      id: string;
      epoch: number;
      filters: SerializedFilter[];
      global: { columns: string[]; needle: string; caseSensitive: boolean } | undefined;
      sorting: SerializedSort[];
      /** Specs of custom predicates, compiled by the runtime extension. */
      custom?: unknown[];
    }
  | { type: 'context'; value: unknown }
  | { type: 'cancel'; id: string };

export type FromWorkerMessage =
  | {
      type: 'result';
      id: string;
      epoch: number;
      filtered: Int32Array;
      sorted: Int32Array;
      ms: number;
    }
  | { type: 'error'; id: string; message: string }
  | { type: 'cancelled'; id: string };

/**
 * The part of a `MessageEvent` or `ErrorEvent` the engine reads. Payloads are validated, never
 * trusted.
 */
export interface WorkerMessageEvent {
  readonly type?: string;
  readonly data?: unknown;
  /** What went wrong, on `error` events; missing when the script could not be loaded. */
  readonly message?: string;
}

/**
 * Minimal structural type satisfied by `Worker`, `MessagePort` and the inline worker. An `error`
 * event means the worker is broken: the engine stops using it and runs on the main thread.
 */
export interface WorkerLike {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  addEventListener(type: 'message' | 'error', listener: (event: WorkerMessageEvent) => void): void;
  removeEventListener(
    type: 'message' | 'error',
    listener: (event: WorkerMessageEvent) => void,
  ): void;
  terminate?(): void;
}

/** What the runtime needs from its global scope. */
export interface WorkerScopeLike {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  addEventListener(type: 'message', listener: (event: WorkerMessageEvent) => void): void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isColumnPayload(value: unknown): value is ColumnPayload {
  if (!isRecord(value) || typeof value.id !== 'string') return false;
  return value.numeric === true
    ? value.values instanceof Float64Array
    : value.numeric === false && Array.isArray(value.values);
}

/**
 * Checks the envelope of a message posted to the worker. Per-row entries (`patches`, filter and
 * sort rules) are only checked to be arrays so validation stays O(columns), not O(rows).
 */
export function isToWorkerMessage(value: unknown): value is ToWorkerMessage {
  if (!isRecord(value)) return false;
  switch (value.type) {
    case 'reset':
      return (
        typeof value.epoch === 'number' &&
        typeof value.slotCount === 'number' &&
        value.alive instanceof Uint8Array &&
        value.root instanceof Uint8Array &&
        Array.isArray(value.columns) &&
        value.columns.every(isColumnPayload)
      );
    case 'columns':
      return (
        typeof value.epoch === 'number' &&
        Array.isArray(value.columns) &&
        value.columns.every(isColumnPayload)
      );
    case 'patch':
      return (
        typeof value.epoch === 'number' &&
        typeof value.slotCount === 'number' &&
        Array.isArray(value.patches)
      );
    case 'query':
      return (
        typeof value.id === 'string' &&
        typeof value.epoch === 'number' &&
        Array.isArray(value.filters) &&
        Array.isArray(value.sorting) &&
        (value.custom === undefined || Array.isArray(value.custom)) &&
        (value.global === undefined || isRecord(value.global))
      );
    case 'context':
      return true;
    case 'cancel':
      return typeof value.id === 'string';
    default:
      return false;
  }
}

/** Checks a message posted back by the worker. */
export function isFromWorkerMessage(value: unknown): value is FromWorkerMessage {
  if (!isRecord(value) || typeof value.id !== 'string') return false;
  switch (value.type) {
    case 'result':
      return (
        typeof value.epoch === 'number' &&
        value.filtered instanceof Int32Array &&
        value.sorted instanceof Int32Array &&
        typeof value.ms === 'number'
      );
    case 'error':
      return typeof value.message === 'string';
    case 'cancelled':
      return true;
    default:
      return false;
  }
}
