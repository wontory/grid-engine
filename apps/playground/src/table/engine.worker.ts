import { startTableWorkerRuntime } from "@grid-engine/adapter-tanstack-table/worker";

import { columns } from "./columns";
import { filterFns, sortFns } from "./functions";

startTableWorkerRuntime({ columns, filterFns, sortFns, globalFilterFn: "tradeSearch" });
