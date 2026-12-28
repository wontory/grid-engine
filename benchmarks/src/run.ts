import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus, totalmem } from 'node:os';
import { fileURLToPath } from 'node:url';

import {
  connectTableToEngine,
  engineCoreRowModel,
  withEngineAccessors,
} from '@grid-engine/adapter-tanstack-table';
import {
  createEngineTableOptions as createV8EngineOptions,
  engineCoreRowModel as engineCoreRowModelV8,
} from '@grid-engine/adapter-tanstack-table-v8';
import {
  columnVirtualizerOptions,
  getGridWindow,
  rowVirtualizerOptions,
} from '@grid-engine/adapter-tanstack-virtual';
import type { EngineQuery, GridEngine } from '@grid-engine/core';
import { createGridEngine } from '@grid-engine/core';
import {
  columnFilteringFeature,
  constructTable,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  filterFn_equals,
  rowPaginationFeature,
  rowSortingFeature,
  sortFn_basic,
  tableFeatures,
} from '@tanstack/table-core';
import { storeReactivityBindings } from '@tanstack/table-core/store-reactivity-bindings';
import type { VirtualizerOptions } from '@tanstack/virtual-core';
import { Virtualizer } from '@tanstack/virtual-core';
import type { TableState as TableStateV8, Updater as UpdaterV8 } from 'table-core-v8';
import {
  createTable as createTableV8,
  functionalUpdate as functionalUpdateV8,
  getCoreRowModel as getCoreRowModelV8,
  getFilteredRowModel as getFilteredRowModelV8,
  getSortedRowModel as getSortedRowModelV8,
} from 'table-core-v8';

import type { BenchRow } from './data';
import { baseColumns, makeRows } from './data';
import { allResults, measure, record, toMarkdown } from './harness';

const quick = process.argv.includes('--quick');
const sizes = quick ? [10_000, 100_000] : [10_000, 100_000, 1_000_000];
const label = (count: number) =>
  count >= 1_000_000 ? `${count / 1_000_000}M` : `${count / 1000}K`;

const query: EngineQuery<BenchRow> = {
  filters: [
    { columnId: 'status', operator: 'equals', value: 'active' },
    { columnId: 'age', operator: 'gte', value: 30 },
  ],
  sorting: [{ columnId: 'score', desc: true }],
};

function nativeQuery(rows: readonly BenchRow[]): BenchRow[] {
  return rows
    .filter((row) => row.status === 'active' && row.age >= 30)
    .sort((a, b) => b.score - a.score || a.id - b.id);
}

function rowAt(rows: readonly BenchRow[], index: number): BenchRow {
  const row = rows[index];
  if (!row) throw new RangeError(`No row at index ${index}.`);
  return row;
}

// ---------------------------------------------------------------------------------------------
// 1. Query processing
// ---------------------------------------------------------------------------------------------

function queryBenchmarks(count: number): void {
  const group = `Query: filter + sort, ${label(count)} rows`;
  const rows = makeRows(count);
  const iterations = count >= 1_000_000 ? 5 : 15;

  measure(group, 'native Array filter + sort', () => nativeQuery(rows), { iterations });

  const cold = createGridEngine<BenchRow>({
    data: rows,
    columns: baseColumns,
    cache: { maxEntries: 0 },
    execution: { mode: 'sync' },
  });
  measure(group, 'engine full run (no cache, scan)', () => cold.query.set(query), {
    iterations,
    setup: () => cold.query.set({}),
  });

  const indexed = createGridEngine<BenchRow>({
    data: rows,
    columns: baseColumns.map((column) =>
      column.id === 'status'
        ? { ...column, index: 'hash' as const }
        : column.id === 'score'
          ? { ...column, index: 'sorted' as const }
          : column,
    ),
    cache: { maxEntries: 0 },
    execution: { mode: 'sync' },
  });
  indexed.query.set(query);
  measure(group, 'engine full run (hash index + sorted index)', () => indexed.query.set(query), {
    iterations,
    setup: () => indexed.query.set({}),
    note: indexed.getMetrics().queries.lastStrategy,
  });

  const cached = createGridEngine<BenchRow>({
    data: rows,
    columns: baseColumns,
    execution: { mode: 'sync' },
  });
  cached.query.set(query);
  measure(group, 'engine cache hit (query switched back)', () => cached.query.set(query), {
    iterations,
    setup: () => cached.query.set({}),
  });

  const live = createGridEngine<BenchRow>({
    data: rows,
    columns: baseColumns,
    execution: { mode: 'sync' },
  });
  live.query.set(query);
  let toggle = 0;
  measure(
    group,
    'update 1 row, filter+sort columns (incremental)',
    () => {
      toggle++;
      live.data.update(toggle % count, { score: toggle % 100, age: 30 + (toggle % 40) });
    },
    { iterations: 200 },
  );
  measure(
    group,
    'update 1 row, unrelated column (incremental)',
    () => {
      toggle++;
      live.data.update(toggle % count, { amount: toggle });
    },
    { iterations: 200 },
  );
  measure(group, 'native recompute after 1 row update', () => nativeQuery(rows), { iterations });

  measure(
    group,
    'update 1% of rows in one batch',
    () => {
      live.data.batch(() => {
        for (let i = 0; i < count / 100; i++)
          live.data.update((i * 97) % count, { score: (i + toggle) % 100 });
      });
      toggle++;
    },
    { iterations: Math.max(3, iterations / 3) },
  );
  live.destroy();
  cold.destroy();
  indexed.destroy();
  cached.destroy();
}

function groupBenchmarks(count: number): void {
  const group = `Group + aggregate (sum, mean, max), ${label(count)} rows`;
  const rows = makeRows(count);
  const columns = baseColumns.map((column) =>
    column.id === 'amount'
      ? { ...column, aggregationFn: 'sum' as const }
      : column.id === 'score'
        ? { ...column, aggregationFn: 'mean' as const }
        : column.id === 'age'
          ? { ...column, aggregationFn: 'max' as const }
          : column,
  );
  const iterations = count >= 1_000_000 ? 5 : 15;
  const grouped: EngineQuery<BenchRow> = { grouping: ['team', 'status'] };

  measure(
    group,
    'native Map group + reduce',
    () => {
      const groups = new Map<
        string,
        { sum: number; scoreSum: number; count: number; max: number }
      >();
      for (const row of rows) {
        const key = `${row.team}|${row.status}`;
        const entry = groups.get(key) ?? { sum: 0, scoreSum: 0, count: 0, max: -Infinity };
        entry.sum += row.amount;
        entry.scoreSum += row.score;
        entry.count++;
        entry.max = Math.max(entry.max, row.age);
        groups.set(key, entry);
      }
      return groups;
    },
    { iterations },
  );

  const cold = createGridEngine<BenchRow>({
    data: rows,
    columns,
    cache: { maxEntries: 0 },
    execution: { mode: 'sync' },
  });
  measure(group, 'engine full grouping', () => cold.query.set(grouped), {
    iterations,
    setup: () => cold.query.set({}),
  });

  const live = createGridEngine<BenchRow>({ data: rows, columns, execution: { mode: 'sync' } });
  live.query.set(grouped);
  let toggle = 0;
  measure(
    group,
    'update 1 row amount (delta for sum/mean, max per group)',
    () => {
      toggle++;
      live.data.update(toggle % count, { amount: toggle });
    },
    { iterations: 100 },
  );
  cold.destroy();
  live.destroy();
}

// ---------------------------------------------------------------------------------------------
// 2. Row model: TanStack default vs engine (Optimized Row Model Path)
// ---------------------------------------------------------------------------------------------

function rowModelBenchmarks(count: number): void {
  const group = `TanStack Table row model, ${label(count)} rows`;
  const columns = baseColumns.map(({ id, accessorKey }) => ({ id, accessorKey }));
  const iterations = count >= 1_000_000 ? 3 : 10;

  // v9 client-side row models
  {
    let data = makeRows(count);
    const features = tableFeatures({
      coreReactivityFeature: storeReactivityBindings(),
      columnFilteringFeature,
      rowSortingFeature,
      rowPaginationFeature,
      filteredRowModel: createFilteredRowModel(),
      sortedRowModel: createSortedRowModel(),
      paginatedRowModel: createPaginatedRowModel(),
      filterFns: { equals: filterFn_equals },
      sortFns: { basic: sortFn_basic },
    });
    const table = constructTable<typeof features, BenchRow>({
      features,
      columns: columns.map((column) => ({
        ...column,
        sortingFn: 'basic' as const,
        filterFn: 'equals' as const,
      })),
      data,
      getRowId: (row: BenchRow) => String(row.id),
      initialState: { pagination: { pageIndex: 0, pageSize: 100 } },
    });
    table.getRowModel();
    // Only `score` changes per edit, so every edit can start from the same row.
    const editedRow = rowAt(data, 5);
    let desc = false;
    measure(
      group,
      'v9 default row models: sort change (page of 100)',
      () => {
        desc = !desc;
        table.setSorting([{ id: 'score', desc }]);
        return table.getRowModel().rows.length;
      },
      { iterations },
    );
    measure(
      group,
      'v9 default row models: 1 row edited (new data array)',
      () => {
        data = data.slice();
        data[5] = { ...editedRow, score: Math.random() };
        table.setOptions((previous) => ({ ...previous, data }));
        return table.getRowModel().rows.length;
      },
      { iterations },
    );
  }

  // v9 + engine
  {
    const engine = createGridEngine<BenchRow>({
      data: makeRows(count),
      columns: baseColumns,
      execution: { mode: 'sync' },
    });
    const features = tableFeatures({
      coreReactivityFeature: storeReactivityBindings(),
      rowSortingFeature,
      rowPaginationFeature,
      coreRowModel: engineCoreRowModel(engine),
    });
    const table = constructTable<typeof features, BenchRow>({
      features,
      columns: withEngineAccessors(columns),
      data: [],
      initialState: { pagination: { pageIndex: 0, pageSize: 100 } },
      manualSorting: true,
      manualPagination: true,
    });
    connectTableToEngine(engine, table);
    table.getRowModel();
    let desc = false;
    measure(
      group,
      'v9 + engine: sort change (page of 100)',
      () => {
        desc = !desc;
        table.setSorting([{ id: 'score', desc }]);
        return table.getRowModel().rows.length;
      },
      { iterations },
    );
    let toggle = 0;
    measure(
      group,
      'v9 + engine: 1 row edited (engine.data.update)',
      () => {
        toggle++;
        engine.data.update(5, { score: toggle });
        return table.getRowModel().rows.length;
      },
      { iterations: 50 },
    );
    engine.destroy();
  }

  // v8 client-side row models vs v8 + engine, no pagination (every row materialized).
  // Skipped at 1M: materializing every row twice exhausts a 12 GB heap (v8 default alone: ~6.4 s).
  if (count > 100_000) return;
  {
    const data = makeRows(count);
    let state: Partial<TableStateV8> = {};
    const options = () => ({
      columns,
      data,
      getCoreRowModel: getCoreRowModelV8<BenchRow>(),
      getFilteredRowModel: getFilteredRowModelV8<BenchRow>(),
      getSortedRowModel: getSortedRowModelV8<BenchRow>(),
      getRowId: (row: BenchRow) => String(row.id),
      state,
      renderFallbackValue: null,
      onStateChange: (updater: UpdaterV8<TableStateV8>) => {
        state = functionalUpdateV8(updater, table.getState());
        table.setOptions((previous) => ({ ...previous, ...options() }));
      },
    });
    const table = createTableV8<BenchRow>(options());
    state = table.initialState;
    table.setOptions((previous) => ({ ...previous, ...options() }));
    table.getRowModel();
    let desc = false;
    measure(
      group,
      'v8 default row models: sort change (all rows)',
      () => {
        desc = !desc;
        table.setSorting([{ id: 'score', desc }]);
        return table.getRowModel().rows.length;
      },
      { iterations },
    );
  }
  {
    const engine = createGridEngine<BenchRow>({
      data: makeRows(count),
      columns: baseColumns,
      execution: { mode: 'sync' },
    });
    let state: Partial<TableStateV8> = {};
    // The engine options always carry this row model in engine mode; v8 reads it only once.
    const coreRowModel = engineCoreRowModelV8(engine);
    const options = () => ({
      columns: withEngineAccessors(columns),
      ...createV8EngineOptions(engine),
      getCoreRowModel: coreRowModel,
      state,
      renderFallbackValue: null,
      onStateChange: (updater: UpdaterV8<TableStateV8>) => {
        const next = functionalUpdateV8(updater, table.getState());
        state = next;
        table.setOptions((previous) => ({ ...previous, ...options() }));
        engine.query.set({
          sorting: next.sorting.map((rule) => ({ columnId: rule.id, desc: rule.desc })),
        });
      },
    });
    const table = createTableV8<BenchRow>(options());
    state = table.initialState;
    table.setOptions((previous) => ({ ...previous, ...options() }));
    table.getRowModel();
    let desc = false;
    measure(
      group,
      'v8 + engine: sort change (all rows)',
      () => {
        desc = !desc;
        table.setSorting([{ id: 'score', desc }]);
        return table.getRowModel().rows.length;
      },
      { iterations },
    );
    engine.destroy();
  }
}

// ---------------------------------------------------------------------------------------------
// 3. Access and two-dimensional virtualization
// ---------------------------------------------------------------------------------------------

function headless(options: Partial<VirtualizerOptions<Element, Element>>, offset: number) {
  // No DOM in Node: without a scroll element the virtualizer reads its viewport size and scroll
  // offset from `initialRect` / `initialOffset`, which is what the observers would report.
  return new Virtualizer<Element, Element>({
    count: 0,
    estimateSize: () => 36,
    getScrollElement: () => null,
    initialRect: { width: 1600, height: 1080 },
    initialOffset: offset,
    observeElementRect: () => undefined,
    observeElementOffset: () => undefined,
    scrollToFn: () => undefined,
    overscan: 2,
    ...options,
  });
}

function accessBenchmarks(rowsCount: number, extraColumns: number): void {
  const totalColumns = baseColumns.length + extraColumns;
  const group = `Access: ${label(rowsCount)} rows × ${totalColumns} columns (${((rowsCount * totalColumns) / 1e6).toFixed(1)}M cells)`;
  const rows = makeRows(rowsCount, extraColumns);
  const columns = [
    ...baseColumns,
    ...Array.from({ length: extraColumns }, (_, index) => ({
      id: `c${index}`,
      accessorKey: `c${index}`,
      size: 100,
    })),
  ];
  const engine: GridEngine<BenchRow> = createGridEngine<BenchRow>({
    data: rows,
    columns,
    execution: { mode: 'sync' },
  });
  engine.access.columns.setLayout({ pinning: { left: ['name'] } });
  const offset = 36 * Math.floor(rowsCount / 2);

  // Virtualizers are created once; only reading the visible data is timed.
  const rowV = headless(rowVirtualizerOptions(engine), offset);
  const colV = headless(columnVirtualizerOptions(engine), 100 * Math.floor(extraColumns / 2));
  const allColumns = Array.from({ length: engine.access.columns.getCount() }, (_, index) => {
    const column = engine.access.columns.getByIndex(index);
    if (!column) throw new RangeError(`No column at index ${index}.`);
    return column;
  });

  measure(
    group,
    'row-only virtualization: visible rows × all columns',
    () => {
      let sum = 0;
      for (const item of rowV.getVirtualItems()) {
        const row = engine.access.rows.getByIndex(item.index);
        for (const column of allColumns) {
          const value = row?.getValue(column.id);
          if (typeof value === 'number') sum += value;
        }
      }
      return sum;
    },
    { iterations: 200 },
  );

  measure(
    group,
    'two-dimensional window: visible rows × visible columns',
    () => {
      const window = getGridWindow(engine, rowV, colV);
      let sum = 0;
      for (const { row } of window.rows) {
        for (const column of window.columns) {
          const value = window.getValue(row, column);
          if (typeof value === 'number') sum += value;
        }
      }
      return sum;
    },
    { iterations: 200 },
  );

  let i = 0;
  measure(
    group,
    '10,000 random getByIndex + getValue',
    () => {
      let sum = 0;
      for (let k = 0; k < 10_000; k++) {
        i = (i * 1103515245 + 12345) % rowsCount;
        const value = engine.access.rows.getByIndex(i)?.getValue('amount');
        if (typeof value === 'number') sum += value;
      }
      return sum;
    },
    { iterations: 20 },
  );
  engine.destroy();
}

// ---------------------------------------------------------------------------------------------
// 4. Memory
// ---------------------------------------------------------------------------------------------

function heapUsed(): number {
  // `gc` is only defined when Node runs with --expose-gc.
  const host: unknown = globalThis;
  if (typeof host === 'object' && host !== null && 'gc' in host && typeof host.gc === 'function')
    host.gc();
  return process.memoryUsage().heapUsed;
}

function memoryBenchmarks(count: number): void {
  const group = `Memory (heap delta), ${label(count)} rows`;
  const rows = makeRows(count);
  const base = heapUsed();
  const engine = createGridEngine<BenchRow>({
    data: rows,
    columns: baseColumns,
    execution: { mode: 'sync' },
  });
  engine.query.set(query);
  const engineBytes = heapUsed() - base;
  record(
    group,
    'engine: store + indexes + active query',
    Math.round(engineBytes / 1024 / 1024),
    'value: MB',
  );
  engine.destroy();

  const before = heapUsed();
  const features = tableFeatures({ coreReactivityFeature: storeReactivityBindings() });
  const table = constructTable<typeof features, BenchRow>({
    features,
    columns: baseColumns.map(({ id, accessorKey }) => ({ id, accessorKey })),
    data: rows,
  });
  table.getRowModel();
  record(
    group,
    'TanStack v9 core row model (all rows materialized)',
    Math.round((heapUsed() - before) / 1024 / 1024),
    'value: MB',
  );
}

// ---------------------------------------------------------------------------------------------

const started = Date.now();
for (const count of sizes) queryBenchmarks(count);
for (const count of sizes) groupBenchmarks(count);
for (const count of sizes.filter((size) => size <= (quick ? 100_000 : 1_000_000)))
  rowModelBenchmarks(count);
accessBenchmarks(100_000, 43);
accessBenchmarks(quick ? 2_000 : 10_000, 493);
memoryBenchmarks(quick ? 100_000 : 1_000_000);

const environment = {
  Date: new Date().toISOString().slice(0, 10),
  Node: process.version,
  CPU: `${cpus()[0]?.model ?? 'unknown'} (${cpus().length} threads)`,
  Memory: `${Math.round(totalmem() / 1024 ** 3)} GB`,
  Mode: quick ? 'quick' : 'full',
  Duration: `${Math.round((Date.now() - started) / 1000)} s`,
  Note: 'Times are medians of repeated runs on the main thread; lower is better.',
};
const outDir = fileURLToPath(new URL('../results/', import.meta.url));
mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}latest.md`, toMarkdown(environment));
writeFileSync(
  `${outDir}latest.json`,
  JSON.stringify({ environment, results: allResults() }, null, 2),
);
console.log(`\nWrote ${outDir}latest.md`);
