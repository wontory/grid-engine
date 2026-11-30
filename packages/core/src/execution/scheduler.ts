import { GridEngineError, cancelledError } from "../errors";
import { now, yieldToMain } from "../utils/yield";

export type TaskPriority = "user-blocking" | "normal" | "background";

const PRIORITY_ORDER: Record<TaskPriority, number> = {
  "user-blocking": 0,
  normal: 1,
  background: 2,
};

export interface TaskContext {
  readonly id: string;
  readonly signal: AbortSignal;
  /** True when the current time slice is used up. */
  shouldYield(): boolean;
  /** Yields to the event loop and starts a new slice. Throws when the task was cancelled. */
  yield(): Promise<void>;
}

export interface ScheduleOptions {
  priority?: TaskPriority;
  /** Tasks with the same key supersede each other: scheduling one cancels the queued/running one. */
  key?: string;
  signal?: AbortSignal;
}

export interface ScheduledTask<T> {
  readonly id: string;
  readonly promise: Promise<T>;
  cancel(): void;
}

export interface SchedulerOptions {
  /** Maximum queued tasks; beyond it the lowest-priority, oldest task is rejected (backpressure). */
  maxQueue?: number;
  /** Length of a time slice in ms. */
  sliceMs?: number;
  /** Tasks running at the same time. */
  concurrency?: number;
}

/**
 * `run` and `resolve` are methods so an `Entry<T>` fits the `Entry` (= `Entry<unknown>`) queue:
 * each entry only ever passes its own `run` result to its own `resolve`.
 */
interface Entry<T = unknown> {
  id: string;
  key: string | undefined;
  priority: number;
  seq: number;
  controller: AbortController;
  run(ctx: TaskContext): Promise<T> | T;
  resolve(value: T): void;
  reject(error: unknown): void;
  started: boolean;
}

const noop = (): void => undefined;

/**
 * Cooperative task scheduler for main-thread work: priorities, latest-wins keys, cancellation,
 * bounded queue (backpressure) and time slicing.
 */
export class Scheduler {
  private readonly queue: Entry[] = [];
  private readonly running = new Set<Entry>();
  private readonly byKey = new Map<string, Entry>();
  private seq = 0;
  private readonly maxQueue: number;
  private readonly sliceMs: number;
  private readonly concurrency: number;
  private destroyed = false;
  stats = { scheduled: 0, completed: 0, cancelled: 0, rejected: 0, failed: 0 };

  constructor(options: SchedulerOptions = {}) {
    this.maxQueue = options.maxQueue ?? 64;
    this.sliceMs = options.sliceMs ?? 8;
    this.concurrency = options.concurrency ?? 1;
  }

  get pending(): number {
    return this.queue.length + this.running.size;
  }

  schedule<T>(
    run: (ctx: TaskContext) => Promise<T> | T,
    options: ScheduleOptions = {},
  ): ScheduledTask<T> {
    if (this.destroyed) {
      const promise = Promise.reject(
        new GridEngineError("DESTROYED", "The scheduler was destroyed."),
      );
      promise.catch(() => undefined);
      return { id: "destroyed", promise, cancel: () => undefined };
    }
    this.seq += 1;
    const id = `task-${this.seq}`;
    const controller = new AbortController();
    const entry: Entry<T> = {
      id,
      key: options.key,
      priority: PRIORITY_ORDER[options.priority ?? "normal"],
      seq: this.seq,
      controller,
      run,
      resolve: noop,
      reject: noop,
      started: false,
    };
    const promise = new Promise<T>((resolve, reject) => {
      entry.resolve = resolve;
      entry.reject = reject;
    });
    if (options.signal) {
      if (options.signal.aborted) controller.abort(options.signal.reason);
      else options.signal.addEventListener("abort", () => this.cancelEntry(entry), { once: true });
    }
    if (options.key !== undefined) {
      const superseded = this.byKey.get(options.key);
      if (superseded)
        this.cancelEntry(superseded, new GridEngineError("STALE", "Superseded by a newer task."));
      this.byKey.set(options.key, entry);
    }
    this.stats.scheduled += 1;
    this.queue.push(entry);
    this.queue.sort((a, b) => a.priority - b.priority || a.seq - b.seq);
    this.enforceLimit();
    queueMicrotask(() => this.pump());
    return { id, promise, cancel: () => this.cancelEntry(entry) };
  }

  cancel(id: string): boolean {
    const entry =
      this.queue.find((candidate) => candidate.id === id) ??
      [...this.running].find((candidate) => candidate.id === id);
    if (!entry) return false;
    this.cancelEntry(entry);
    return true;
  }

  cancelKey(key: string): void {
    const entry = this.byKey.get(key);
    if (entry) this.cancelEntry(entry);
  }

  cancelAll(error: unknown = cancelledError()): void {
    for (const entry of [...this.queue, ...this.running]) this.cancelEntry(entry, error);
  }

  destroy(): void {
    this.cancelAll(new GridEngineError("DESTROYED", "The engine was destroyed."));
    this.destroyed = true;
  }

  /** Drives a time-sliceable generator, yielding to the event loop whenever the slice is used up. */
  static async drive<T>(generator: Generator<void, T>, ctx: TaskContext): Promise<T> {
    for (;;) {
      const step = generator.next();
      if (step.done) return step.value;
      if (ctx.shouldYield()) await ctx.yield();
    }
  }

  private enforceLimit(): void {
    while (this.queue.length > this.maxQueue) {
      let victim = this.queue[this.queue.length - 1];
      if (victim === undefined) return;
      for (const entry of this.queue) {
        if (
          entry.priority > victim.priority ||
          (entry.priority === victim.priority && entry.seq < victim.seq)
        ) {
          victim = entry;
        }
      }
      this.stats.rejected += 1;
      this.cancelEntry(victim, new GridEngineError("BACKPRESSURE", "The task queue is full."));
    }
  }

  private cancelEntry(entry: Entry, error: unknown = cancelledError()): void {
    const queued = this.queue.indexOf(entry);
    if (queued !== -1) this.queue.splice(queued, 1);
    if (entry.key !== undefined && this.byKey.get(entry.key) === entry)
      this.byKey.delete(entry.key);
    if (!entry.controller.signal.aborted) {
      entry.controller.abort(error);
      if (!(error instanceof GridEngineError && error.code === "BACKPRESSURE"))
        this.stats.cancelled += 1;
    }
    entry.reject(error);
    this.running.delete(entry);
    queueMicrotask(() => this.pump());
  }

  private pump(): void {
    while (this.running.size < this.concurrency) {
      const entry = this.queue.shift();
      if (entry === undefined) return;
      if (entry.controller.signal.aborted) continue;
      entry.started = true;
      this.running.add(entry);
      void this.execute(entry);
    }
  }

  private async execute(entry: Entry): Promise<void> {
    let sliceStart = now();
    const { signal } = entry.controller;
    const ctx: TaskContext = {
      id: entry.id,
      signal,
      shouldYield: () => now() - sliceStart >= this.sliceMs,
      yield: async () => {
        await yieldToMain();
        if (signal.aborted) throw signal.reason ?? cancelledError();
        sliceStart = now();
      },
    };
    try {
      const value = await entry.run(ctx);
      if (!signal.aborted) {
        this.stats.completed += 1;
        entry.resolve(value);
      }
    } catch (error) {
      if (!signal.aborted) {
        this.stats.failed += 1;
        entry.reject(error);
      }
    } finally {
      this.running.delete(entry);
      if (entry.key !== undefined && this.byKey.get(entry.key) === entry)
        this.byKey.delete(entry.key);
      this.pump();
    }
  }
}
