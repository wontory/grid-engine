import type { GridEngine } from "@grid-engine/core";
import type { RefObject } from "react";
import { useEffect, useState } from "react";

import type { Trade } from "../data/trades";

/** Inner size of an element, kept up to date. */
export function useSize(ref: RefObject<HTMLElement | null>): { width: number; height: number } {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(
    function observeSize() {
      const el = ref.current;
      if (!el) return;
      const observer = new ResizeObserver(() =>
        setSize({ width: el.clientWidth, height: el.clientHeight }),
      );
      observer.observe(el);
      return () => observer.disconnect();
    },
    [ref],
  );
  return size;
}

export function useLiveUpdates(engine: GridEngine<Trade>, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => {
      const size = engine.data.size;
      engine.data.batch(() => {
        for (let i = 0; i < 500; i += 1) {
          const id = Math.floor(Math.random() * size);
          const row = engine.data.get(id);
          if (row)
            engine.data.update(id, {
              pnl: Math.round((row.pnl + (Math.random() - 0.5) * 100) * 100) / 100,
            });
        }
      });
    }, 100);
    return () => clearInterval(timer);
  }, [engine, enabled]);
}
