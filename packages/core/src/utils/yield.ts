interface YieldingScheduler {
  yield: () => Promise<void>;
}

function isYieldingScheduler(value: unknown): value is YieldingScheduler {
  return (
    typeof value === "object" &&
    value !== null &&
    "yield" in value &&
    typeof value.yield === "function"
  );
}

/** Gives the event loop a chance to run (input, rendering, messages). */
export function yieldToMain(): Promise<void> {
  const scheduler = "scheduler" in globalThis ? globalThis.scheduler : undefined;
  if (isYieldingScheduler(scheduler)) return scheduler.yield();
  if (typeof MessageChannel !== "undefined") {
    return new Promise((resolve) => {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => {
        channel.port1.close();
        resolve();
      };
      channel.port2.postMessage(null);
    });
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export const now: () => number =
  typeof performance !== "undefined" && typeof performance.now === "function"
    ? () => performance.now()
    : () => Date.now();
