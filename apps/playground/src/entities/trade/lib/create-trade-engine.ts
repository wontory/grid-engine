import { createGridEngine } from '@grid-engine/core';
import type { GridEngine } from '@grid-engine/core';

import { getTrades } from '../model/trades';
import type { Trade } from '../model/trades';

export interface EngineConfig {
  rows: number;
  worker: boolean;
}

/** An engine holding `rows` generated trades, running its queries in a worker when asked to. */
export function createTradeEngine({ rows, worker }: EngineConfig): GridEngine<Trade> {
  return createGridEngine<Trade>({
    data: getTrades(rows),
    execution: worker
      ? {
          worker: () =>
            new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' }),
        }
      : {},
  });
}
