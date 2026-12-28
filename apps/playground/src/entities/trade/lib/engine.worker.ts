import { startTableWorkerRuntime } from '@grid-engine/adapter-tanstack-table/worker';

import { columns } from '../model/columns';
import { filterFns, sortFns } from '../model/functions';

startTableWorkerRuntime({ columns, filterFns, sortFns, globalFilterFn: 'tradeSearch' });
