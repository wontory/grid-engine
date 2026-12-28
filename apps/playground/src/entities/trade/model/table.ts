import type { useEngineTable } from '@grid-engine/adapter-tanstack-table/react';

import type { Features } from './features';
import type { Trade } from './trades';

export type Table = ReturnType<typeof useEngineTable<Features, Trade>>;

export type TableState = Table['store']['state'];
