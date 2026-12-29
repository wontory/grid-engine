import type { GridEngine } from '@grid-engine/core';
import { useEffect } from 'react';

import type { Trade } from '@/entities/trade';

/** Changes 500 random rows ten times a second while enabled. */
export function useLiveUpdates(engine: GridEngine<Trade>, enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => {
      const size = engine.data.size;
      engine.data.batch(() => {
        for (let i = 0; i < 500; i++) {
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
