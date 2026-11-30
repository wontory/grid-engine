import type { WorkerLike, WorkerMessageEvent, WorkerScopeLike } from "../execution/protocol";
import { startWorkerRuntime } from "./runtime";

type Listener = (event: WorkerMessageEvent) => void;

/**
 * Runs the worker runtime on the current thread, with the same asynchronous, structured-clone
 * message semantics as a real `Worker`. Useful for tests, SSR and environments without workers.
 */
export function createInlineWorker(): WorkerLike {
  const toWorker = new Set<Listener>();
  const fromWorker = new Set<Listener>();
  let terminated = false;

  const deliver = (listeners: Set<Listener>, message: unknown) => {
    const data = structuredClone(message);
    setTimeout(() => {
      if (terminated) return;
      for (const listener of listeners) listener({ data });
    }, 0);
  };

  const scope: WorkerScopeLike = {
    postMessage: (message) => deliver(fromWorker, message),
    addEventListener: (_type, listener) => {
      toWorker.add(listener);
    },
  };
  startWorkerRuntime(scope);

  return {
    postMessage: (message) => deliver(toWorker, message),
    addEventListener: (_type, listener) => {
      fromWorker.add(listener);
    },
    removeEventListener: (_type, listener) => {
      fromWorker.delete(listener);
    },
    terminate: () => {
      terminated = true;
      toWorker.clear();
      fromWorker.clear();
    },
  };
}
