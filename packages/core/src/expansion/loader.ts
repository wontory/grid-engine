import { cancelledError, GridEngineError, isAbortLike } from '../errors';
import type { LoadState, LoadStatus } from '../types';
import { noop } from '../utils/noop';

export interface LoadContext {
  readonly signal: AbortSignal;
  /** 1 for the first try, then 2, 3… on retries. */
  readonly attempt: number;
  readonly requestId: string;
}

export interface LoaderOptions {
  /** Automatic retries after a failure. Default 0. */
  retries?: number;
  /** Delay before retry `attempt` (ms). Default exponential from 200ms. */
  retryDelay?: (attempt: number) => number;
  /** Successful results kept (LRU). Default unlimited. */
  maxEntries?: number;
  /** Loads running at the same time. Default 6. */
  concurrency?: number;
}

const IDLE = Object.freeze({
  status: 'idle',
  data: undefined,
  error: undefined,
  attempts: 0,
  updatedAt: 0,
} as const);

/** A success state always carries its data, even when `V` itself admits `undefined`. */
type StoredState<V> =
  | (LoadState<V> & { readonly status: 'success'; readonly data: V })
  | (LoadState<V> & { readonly status: Exclude<LoadStatus, 'success'> });

interface Flight<V> {
  token: number;
  controller: AbortController;
  promise: Promise<V>;
}

/**
 * Shared loading infrastructure for child rows and detail data: request deduplication, loading /
 * error state, retries, cancellation, a result cache and stale-response protection.
 */
export class KeyedLoader<K extends string | number, V> {
  private readonly states = new Map<K, StoredState<V>>();
  private readonly flights = new Map<K, Flight<V>>();
  private readonly listeners = new Set<(key: K, state: LoadState<V>) => void>();
  private readonly waiting: Array<() => void> = [];
  private active = 0;
  private token = 0;
  private destroyed = false;

  constructor(private readonly options: LoaderOptions = {}) {}

  get(key: K): LoadState<V> {
    return this.states.get(key) ?? IDLE;
  }

  subscribe(listener: (key: K, state: LoadState<V>) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Loads `key` with `fn`. Concurrent calls share one request; a cached success is returned
   * without loading unless `force` is set.
   */
  load(
    key: K,
    fn: (ctx: LoadContext) => Promise<V>,
    options: { force?: boolean } = {},
  ): Promise<V> {
    if (this.destroyed)
      return Promise.reject(new GridEngineError('DESTROYED', 'The engine was destroyed.'));
    const flight = this.flights.get(key);
    if (flight && !options.force) return flight.promise;
    const state = this.states.get(key);
    if (state?.status === 'success' && !options.force) {
      this.touch(key, state);
      return Promise.resolve(state.data);
    }
    if (flight) this.abortFlight(key, flight);
    return this.start(key, fn);
  }

  /** Forgets the state and cancels a running load (e.g. the parent row was deleted). */
  invalidate(key: K): void {
    const flight = this.flights.get(key);
    if (flight) this.abortFlight(key, flight);
    if (this.states.delete(key)) this.emit(key, IDLE);
  }

  clear(): void {
    for (const key of [...this.states.keys(), ...this.flights.keys()]) this.invalidate(key);
  }

  destroy(): void {
    this.clear();
    this.destroyed = true;
    this.listeners.clear();
  }

  private async start(key: K, fn: (ctx: LoadContext) => Promise<V>): Promise<V> {
    this.token++;
    const token = this.token;
    const controller = new AbortController();
    let resolveFlight: (value: V) => void = noop;
    let rejectFlight: (error: unknown) => void = noop;
    const promise = new Promise<V>((resolve, reject) => {
      resolveFlight = resolve;
      rejectFlight = reject;
    });
    promise.catch(() => undefined);
    this.flights.set(key, { token, controller, promise });
    const previous = this.states.get(key);
    this.update(key, {
      status: 'loading',
      data: previous?.data,
      error: undefined,
      attempts: previous?.attempts ?? 0,
      updatedAt: Date.now(),
    });

    const retries = this.options.retries ?? 0;
    const delay = this.options.retryDelay ?? ((attempt: number) => 200 * 2 ** (attempt - 1));
    await this.acquire();
    let attempt = 0;
    try {
      for (;;) {
        if (controller.signal.aborted) throw controller.signal.reason ?? cancelledError();
        attempt++;
        try {
          const data = await fn({
            signal: controller.signal,
            attempt,
            requestId: `${String(key)}#${token}`,
          });
          if (!this.isCurrent(key, token))
            throw new GridEngineError('STALE', 'A newer load replaced this one.');
          this.flights.delete(key);
          this.update(key, {
            status: 'success',
            data,
            error: undefined,
            attempts: attempt,
            updatedAt: Date.now(),
          });
          resolveFlight(data);
          return data;
        } catch (error) {
          if (controller.signal.aborted || isAbortLike(error) || !this.isCurrent(key, token))
            throw error;
          if (attempt > retries) throw error;
          await sleep(delay(attempt), controller.signal);
        }
      }
    } catch (error) {
      if (this.isCurrent(key, token)) {
        this.flights.delete(key);
        if (!controller.signal.aborted && !isAbortLike(error)) {
          this.update(key, {
            status: 'error',
            data: this.states.get(key)?.data,
            error,
            attempts: attempt,
            updatedAt: Date.now(),
          });
        }
      }
      rejectFlight(error);
      return promise;
    } finally {
      this.release();
    }
  }

  private isCurrent(key: K, token: number): boolean {
    return this.flights.get(key)?.token === token;
  }

  private abortFlight(key: K, flight: Flight<V>): void {
    this.flights.delete(key);
    flight.controller.abort(cancelledError());
  }

  private acquire(): Promise<void> {
    const limit = this.options.concurrency ?? 6;
    if (this.active < limit) {
      this.active++;
      return Promise.resolve();
    }
    return new Promise((resolve) =>
      this.waiting.push(() => {
        this.active++;
        resolve();
      }),
    );
  }

  private release(): void {
    this.active--;
    const next = this.waiting.shift();
    if (next) next();
  }

  private touch(key: K, state: StoredState<V>): void {
    this.states.delete(key);
    this.states.set(key, state);
  }

  private update(key: K, state: StoredState<V>): void {
    if (state === IDLE) this.states.delete(key);
    else {
      this.states.delete(key);
      this.states.set(key, state);
    }
    this.evict();
    this.emit(key, state);
  }

  private evict(): void {
    const max = this.options.maxEntries;
    if (max === undefined || this.states.size <= max) return;
    for (const [key, state] of this.states) {
      if (this.states.size <= max) break;
      if (state.status === 'loading') continue;
      this.states.delete(key);
      this.emit(key, IDLE);
    }
  }

  private emit(key: K, state: LoadState<V>): void {
    for (const listener of this.listeners) listener(key, state);
  }
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason ?? cancelledError());
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(signal.reason ?? cancelledError());
      },
      { once: true },
    );
  });
}
