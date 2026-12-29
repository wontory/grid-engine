import { createGridEngine } from '@grid-engine/core';
import type { GridEngine, GridEngineOptions } from '@grid-engine/core';
import { createInlineWorker } from '@grid-engine/core/worker';
import {
  sortingFns as builtInSortingFns,
  createTable,
  functionalUpdate,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
} from '@tanstack/table-core';
import type {
  ColumnDef,
  ColumnFiltersState,
  FilterFn,
  FilterFnOption,
  SortingFn,
  SortingFnOption,
  SortingState,
  Table,
  TableState,
  Updater,
} from '@tanstack/table-core';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createEngineTableOptions,
  createTableSync,
  toEngineColumns,
  withEngineAccessors,
} from '../src';
import type { EngineExtension, EngineProcessing } from '../src';
import { engineCustomFilters, engineFunctions, getEngineContext } from '../src/functions';
import type { EngineRow } from '../src/functions';
import { createTableWorkerExtension } from '../src/worker';

interface Person {
  id: string;
  name: string;
  team: string;
  age: number | undefined;
}

const people: Person[] = [
  { id: 'a', name: 'Ann', team: 'red', age: 31 },
  { id: 'b', name: 'Bob', team: 'blue', age: 25 },
  { id: 'c', name: 'Cid', team: 'red', age: undefined },
  { id: 'd', name: 'Dee', team: 'blue', age: 40 },
  { id: 'e', name: 'Eve', team: 'red', age: 25 },
];

// Functions typed for engine rows; they are valid TanStack filter / sort functions too.
const atLeast = (row: EngineRow<Person>, columnId: string, value: number) =>
  Number(row.getValue(columnId) ?? -1) >= value;
atLeast.resolveFilterValue = (value: unknown) => Number(value);

const nameOrTeam = (row: EngineRow<Person>, columnId: string, value: { text: string }) =>
  String(row.getValue(columnId)).toLowerCase().includes(value.text);

const byLength = (rowA: EngineRow<Person>, rowB: EngineRow<Person>, columnId: string) =>
  String(rowA.getValue(columnId)).length - String(rowB.getValue(columnId)).length;

// Not registered: the worker cannot run it.
const inlineAtLeast = (row: EngineRow<Person>, columnId: string, value: number) =>
  Number(row.getValue(columnId) ?? -1) >= value;

const notEveryThird = (row: EngineRow<Person>) => row.index % 3 !== 0 && row.id !== 'r7';

const inContextTeams = (row: EngineRow<Person>, columnId: string) => {
  const context = getEngineContext(row);
  const teams =
    typeof context === 'object' && context !== null ? Reflect.get(context, 'teams') : [];
  return Array.isArray(teams) && teams.includes(row.getValue(columnId));
};

/** Red rows last in both directions; the others by name in the rule's direction. */
function redLast(
  rowA: EngineRow<Person>,
  rowB: EngineRow<Person>,
  columnId: string,
  context: { desc: boolean } = { desc: false },
): number {
  const a = rowA.original.team === 'red';
  const b = rowB.original.team === 'red';
  if (a !== b) return a ? 1 : -1;
  const x = String(rowA.getValue(columnId));
  const y = String(rowB.getValue(columnId));
  const result = x === y ? 0 : x > y ? 1 : -1;
  return context.desc ? -result : result;
}
redLast.handlesDirection = true;

// Read fields other than the column value.
const notBlue = (row: EngineRow<Person>) => row.original.team !== 'blue';
const byAge = (rowA: EngineRow<Person>, rowB: EngineRow<Person>) =>
  (rowA.original.age ?? -1) - (rowB.original.age ?? -1);

const filterFns: Record<string, FilterFn<Person>> = {
  atLeast,
  nameOrTeam,
  notEveryThird,
  inContextTeams,
  notBlue,
};
// TanStack's own built-ins registered under names of their own: exact TanStack order.
const sortingFns: Record<string, SortingFn<Person>> = {
  byLength,
  byAge,
  redLast,
  exactAlphanumeric: builtInSortingFns.alphanumeric,
  exactAlphanumericCaseSensitive: builtInSortingFns.alphanumericCaseSensitive,
  exactText: builtInSortingFns.text,
  exactTextCaseSensitive: builtInSortingFns.textCaseSensitive,
};

type Columns = ColumnDef<Person>[];
interface TableInput {
  defaultColumn?: Partial<ColumnDef<Person>>;
  sortDescFirst?: boolean;
  enableSorting?: boolean;
}

// v8 types registered names through declaration merging (FilterFns / SortingFns), which would make
// `filterFns` required for every table type-checked with this file; the tests name them through a
// guard instead.
function isOption<T>(_value: unknown): _value is T {
  return true;
}

function registered<T>(name: string): T {
  if (!isOption<T>(name)) throw new Error('Unreachable.');
  return name;
}

const sortBy = (name: string) => registered<SortingFnOption<Person>>(name);
const filterBy = (name: string) => registered<FilterFnOption<Person>>(name);

const baseColumns: Columns = [
  { accessorKey: 'name' },
  { accessorKey: 'team' },
  { accessorKey: 'age', filterFn: atLeast },
];

/** Vanilla v8 table with self-managed state, synced into the engine after each change. */
function setup(
  input: {
    data?: Person[];
    columns?: Columns;
    globalFilterFn?: FilterFnOption<Person>;
    engine?: Partial<GridEngineOptions<Person>>;
    extensions?: readonly EngineExtension<Person>[];
    processing?: EngineProcessing;
    rowModels?: boolean;
    table?: TableInput;
  } = {},
) {
  const columns = input.columns ?? baseColumns;
  const engine = createGridEngine<Person>({
    data: input.data ?? people,
    getRowId: (row) => row.id,
    columns: toEngineColumns<Person>(columns),
    ...input.engine,
  });
  const processing = input.processing ? { processing: input.processing } : {};
  let state: Partial<TableState> = {};
  let sync: (() => void) | undefined;
  const options = () => ({
    ...input.table,
    columns: withEngineAccessors(columns, engine, input.table),
    getCoreRowModel: getCoreRowModel<Person>(),
    ...(input.rowModels
      ? {
          getFilteredRowModel: getFilteredRowModel<Person>(),
          getSortedRowModel: getSortedRowModel<Person>(),
        }
      : {}),
    filterFns,
    sortingFns,
    ...(input.globalFilterFn === undefined ? {} : { globalFilterFn: input.globalFilterFn }),
    ...createEngineTableOptions(engine, processing),
    state,
    renderFallbackValue: null,
    onStateChange: (updater: Updater<TableState>) => {
      state = functionalUpdate(updater, table.getState());
      table.setOptions((previous) => ({ ...previous, ...options() }));
      sync?.();
    },
  });
  const table: Table<Person> = createTable<Person>(options());
  state = table.initialState;
  table.setOptions((previous) => ({ ...previous, ...options() }));
  sync = createTableSync(engine, table, {
    columns,
    extensions: input.extensions ?? [engineFunctions()],
    ...processing,
  });
  sync();
  const ids = () => table.getRowModel().rows.map((row) => row.id);
  return { engine, table, ids };
}

/** A table for first sort direction checks. */
function first(table: TableInput, columns?: Columns) {
  return setup({ table, ...(columns ? { columns } : {}) }).table;
}

function reference(
  data: Person[],
  columns: Columns,
  globalFilterFn?: FilterFnOption<Person>,
  tableInput: TableInput = {},
) {
  let state: Partial<TableState> = {};
  const options = () => ({
    ...tableInput,
    data,
    columns,
    getRowId: (row: Person) => row.id,
    getCoreRowModel: getCoreRowModel<Person>(),
    getFilteredRowModel: getFilteredRowModel<Person>(),
    getSortedRowModel: getSortedRowModel<Person>(),
    filterFns,
    sortingFns,
    ...(globalFilterFn ? { globalFilterFn } : {}),
    state,
    renderFallbackValue: null,
    onStateChange: (updater: Updater<TableState>) => {
      state = functionalUpdate(updater, table.getState());
      table.setOptions((previous) => ({ ...previous, ...options() }));
    },
  });
  const table: Table<Person> = createTable<Person>(options());
  state = table.initialState;
  table.setOptions((previous) => ({ ...previous, ...options() }));
  return table;
}

/** Random numbers from 0 up to 1 (mulberry32); the same seed gives the same sequence. */
function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function randomPeople(count: number, seed: number): Person[] {
  const random = createRandom(seed);
  const teams = ['red', 'blue', 'green', 'gold'];
  const parts = ['a', 'B', 'z', 'é', '-', '0', '7', '10', '0042', 'Item'];
  return Array.from({ length: count }, (_, i) => {
    let name = '';
    for (let left = Math.floor(random() * 4); left >= 0; left--)
      name += parts[Math.floor(random() * parts.length)] ?? '';
    return {
      id: `r${i}`,
      name,
      team: teams[Math.floor(random() * teams.length)] ?? 'red',
      age: random() < 0.15 ? undefined : Math.floor(random() * 60),
    };
  });
}

async function settle(engine: GridEngine<Person>) {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await engine.execution.whenIdle();
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('engine mode with function filter and sort functions (v8)', () => {
  it('filters with a function filterFn and resolveFilterValue', () => {
    const { table, ids } = setup();
    table.setColumnFilters([{ id: 'age', value: '30' }]);
    expect(ids()).toEqual(['a', 'd']);
  });

  it('applies a function globalFilterFn with an object value', () => {
    const { table, ids } = setup({ globalFilterFn: nameOrTeam });
    table.setGlobalFilter({ text: 'bl' });
    expect(ids()).toEqual(['b', 'd']);
  });

  it('sorts with a function sortingFn in both directions and with invertSorting', () => {
    const data = [
      { id: 'x', name: 'ccc', team: 'red', age: 1 },
      { id: 'y', name: 'a', team: 'red', age: 2 },
      { id: 'z', name: 'bb', team: 'red', age: 3 },
    ];
    const { table, ids } = setup({
      data,
      columns: [{ accessorKey: 'name', sortingFn: byLength }],
    });
    table.setSorting([{ id: 'name', desc: false }]);
    expect(ids()).toEqual(['y', 'z', 'x']);
    table.setSorting([{ id: 'name', desc: true }]);
    expect(ids()).toEqual(['x', 'z', 'y']);
    const inverted = setup({
      data,
      columns: [{ accessorKey: 'name', sortingFn: byLength, invertSorting: true }],
    });
    inverted.table.setSorting([{ id: 'name', desc: false }]);
    expect(inverted.ids()).toEqual(['x', 'z', 'y']);
  });

  it("places undefined like the highest values by default and keeps 'last' fixed", () => {
    const { table, ids } = setup();
    table.setSorting([{ id: 'age', desc: false }]);
    expect(ids().at(-1)).toBe('c');
    table.setSorting([{ id: 'age', desc: true }]);
    expect(ids()[0]).toBe('c');
    const fixed = setup({ columns: [{ accessorKey: 'age', sortUndefined: 'last' }] });
    fixed.table.setSorting([{ id: 'age', desc: true }]);
    expect(fixed.ids().at(-1)).toBe('c');
  });

  it('keeps rows last in both directions with a direction-aware registered sort', async () => {
    // redLast reads `team` besides the column value; the worker replicates it through dependsOn.
    const columns: Columns = [
      {
        accessorKey: 'name',
        sortingFn: sortBy('redLast'),
        meta: { engine: { dependsOn: ['team'] } },
      },
      { accessorKey: 'team' },
    ];
    const extension = createTableWorkerExtension({ columns, filterFns, sortingFns });
    const variants: Partial<GridEngineOptions<Person>>[] = [
      {},
      { execution: { worker: () => createInlineWorker({ extension }), workerThreshold: 1 } },
    ];
    const locations: string[] = [];
    for (const engine of variants) {
      const ours = setup({ columns, engine });
      ours.table.setSorting([{ id: 'name', desc: false }]);
      await settle(ours.engine);
      expect(ours.ids()).toEqual(['b', 'd', 'a', 'c', 'e']);
      ours.table.setSorting([{ id: 'name', desc: true }]);
      await settle(ours.engine);
      expect(ours.ids()).toEqual(['d', 'b', 'e', 'c', 'a']);
      locations.push(ours.engine.query.getState().location ?? '');
    }
    expect(locations).toEqual(['main', 'worker']);
  });

  it('groups the rows a function filter keeps', () => {
    const { table } = setup();
    table.setColumnFilters([{ id: 'age', value: 25 }]);
    table.setGrouping(['team']);
    expect(table.getRowModel().rows.map((row) => row.getGroupingValue('team'))).toEqual([
      'red',
      'blue',
    ]);
  });

  it('appends engine filters with engineCustomFilters (an OR across columns)', () => {
    const { table, ids } = setup({
      extensions: [
        engineFunctions(),
        engineCustomFilters<Person>(() => [
          {
            key: 'red-or-old',
            predicate: (person) => person.team === 'red' || (person.age ?? 0) > 35,
          },
        ]),
      ],
    });
    table.setColumnFilters([{ id: 'age', value: 26 }]);
    expect(ids()).toEqual(['a', 'd']);
  });

  it("matches TanStack's row models with function fns and TanStack's own built-ins", () => {
    const data = randomPeople(400, 11);
    const columns: Columns = [
      { accessorKey: 'name', sortingFn: byLength },
      { id: 'exact', accessorFn: (row) => row.name, sortingFn: sortBy('exactAlphanumeric') },
      {
        id: 'exactCase',
        accessorFn: (row) => row.name,
        sortingFn: sortBy('exactAlphanumericCaseSensitive'),
      },
      { id: 'text', accessorFn: (row) => row.name, sortingFn: sortBy('exactText') },
      {
        id: 'textCase',
        accessorFn: (row) => row.name,
        sortingFn: sortBy('exactTextCaseSensitive'),
      },
      { accessorKey: 'team', filterFn: nameOrTeam },
      { accessorKey: 'age', filterFn: atLeast },
      {
        id: 'slot',
        accessorFn: (row) => row.id,
        filterFn: notEveryThird,
        enableGlobalFilter: false,
      },
    ];
    const ours = setup({ data, columns, globalFilterFn: nameOrTeam });
    const ref = reference(data, columns, nameOrTeam);
    const scenarios: {
      columnFilters: ColumnFiltersState;
      globalFilter: unknown;
      sorting: SortingState;
    }[] = [
      { columnFilters: [], globalFilter: undefined, sorting: [{ id: 'age', desc: true }] },
      { columnFilters: [], globalFilter: undefined, sorting: [{ id: 'exact', desc: false }] },
      { columnFilters: [], globalFilter: undefined, sorting: [{ id: 'exactCase', desc: true }] },
      { columnFilters: [], globalFilter: undefined, sorting: [{ id: 'text', desc: false }] },
      { columnFilters: [], globalFilter: undefined, sorting: [{ id: 'textCase', desc: true }] },
      {
        columnFilters: [{ id: 'team', value: { text: 're' } }],
        globalFilter: undefined,
        sorting: [
          { id: 'name', desc: false },
          { id: 'exact', desc: false },
        ],
      },
      {
        columnFilters: [
          { id: 'age', value: '20' },
          { id: 'slot', value: true },
        ],
        globalFilter: { text: 'a' },
        sorting: [
          { id: 'exact', desc: true },
          { id: 'age', desc: true },
        ],
      },
    ];
    for (const scenario of scenarios) {
      for (const table of [ours.table, ref]) {
        table.setColumnFilters(scenario.columnFilters);
        table.setGlobalFilter(scenario.globalFilter);
        table.setSorting(scenario.sorting);
      }
      expect(ours.ids()).toEqual(ref.getRowModel().rows.map((row) => row.id));
    }
  });

  it('hands single stages back to the table with processing', () => {
    const data = randomPeople(200, 5);
    const columns: Columns = [
      { accessorKey: 'name' },
      { accessorKey: 'team', filterFn: 'equalsString' },
      { accessorKey: 'age', sortingFn: 'basic' },
    ];
    const ref = reference(data, columns);
    const filters = [{ id: 'team', value: 'red' }];
    const sorting = [{ id: 'age', desc: true }];
    ref.setColumnFilters(filters);
    ref.setSorting(sorting);
    const expected = ref.getRowModel().rows.map((row) => row.id);
    const combinations: EngineProcessing[] = [
      { sorting: false },
      { filtering: false },
      { filtering: false, sorting: false },
    ];
    for (const processing of combinations) {
      const ours = setup({ data, columns, processing, rowModels: true });
      ours.table.setColumnFilters(filters);
      ours.table.setSorting(sorting);
      expect(ours.ids()).toEqual(expected);
      const query = ours.engine.query.get();
      expect((query.filters ?? []).length > 0).toBe(processing.filtering !== false);
      expect((query.sorting ?? []).length > 0).toBe(processing.sorting !== false);
    }
  });
});

describe('table options and table state (v8)', () => {
  it('recomputes function filters and sorts when only another field changes', () => {
    const columns: Columns = [
      { accessorKey: 'name', filterFn: notBlue, sortingFn: byAge },
      { accessorKey: 'team' },
      { accessorKey: 'age' },
    ];
    const { table, engine, ids } = setup({ columns });
    table.setColumnFilters([{ id: 'name', value: true }]);
    table.setSorting([{ id: 'name', desc: false }]);
    expect(ids()).toEqual(['c', 'e', 'a']);
    engine.data.update('a', { team: 'blue' });
    expect(ids()).toEqual(['c', 'e']);
    engine.data.update('c', { age: 50 });
    expect(ids()).toEqual(['e', 'c']);
    engine.data.update('b', { team: 'red' });
    expect(ids()).toEqual(['b', 'e', 'c']);
  });

  it('applies defaultColumn fields under each column, as TanStack does', () => {
    const data = randomPeople(300, 7);
    const columns: Columns = [
      { accessorKey: 'name' },
      { accessorKey: 'team', sortingFn: sortBy('basic'), enableGlobalFilter: true },
      { accessorKey: 'age', enableSorting: true },
    ];
    const tableInput: TableInput = {
      defaultColumn: {
        filterFn: atLeast,
        sortingFn: byLength,
        sortUndefined: -1,
        invertSorting: true,
        enableGlobalFilter: false,
      },
    };
    const ours = setup({ data, columns, table: tableInput });
    const ref = reference(data, columns, undefined, tableInput);
    expect(ours.table.getColumn('age')?.getFilterFn()).toBe(atLeast);
    const scenarios: {
      columnFilters: ColumnFiltersState;
      globalFilter: unknown;
      sorting: SortingState;
    }[] = [
      { columnFilters: [{ id: 'age', value: '30' }], globalFilter: undefined, sorting: [] },
      { columnFilters: [], globalFilter: undefined, sorting: [{ id: 'name', desc: false }] },
      { columnFilters: [], globalFilter: undefined, sorting: [{ id: 'age', desc: true }] },
      { columnFilters: [], globalFilter: 're', sorting: [{ id: 'team', desc: false }] },
    ];
    for (const scenario of scenarios) {
      for (const table of [ours.table, ref]) {
        table.setColumnFilters(scenario.columnFilters);
        table.setGlobalFilter(scenario.globalFilter);
        table.setSorting(scenario.sorting);
      }
      expect(ours.ids()).toEqual(ref.getRowModel().rows.map((row) => row.id));
    }
    // enableSorting from defaultColumn: only `age` (enabled on the column) sorts.
    const unsortable = setup({ data, columns, table: { defaultColumn: { enableSorting: false } } });
    unsortable.table.setSorting([
      { id: 'name', desc: true },
      { id: 'age', desc: false },
    ]);
    expect(unsortable.engine.query.get().sorting).toEqual([{ columnId: 'age', desc: false }]);
  });

  it("follows TanStack's order for the first sort direction", () => {
    // Inferred: strings ascending, anything else descending.
    expect(first({}).getColumn('name')?.getFirstSortDir()).toBe('asc');
    expect(first({}).getColumn('age')?.getFirstSortDir()).toBe('desc');
    // The table option comes before the inferred direction.
    expect(first({ sortDescFirst: true }).getColumn('name')?.getFirstSortDir()).toBe('desc');
    expect(first({ sortDescFirst: false }).getColumn('age')?.getFirstSortDir()).toBe('asc');
    // The column (or defaultColumn) comes before the table option.
    const own = first({ sortDescFirst: true }, [{ accessorKey: 'name', sortDescFirst: false }]);
    expect(own.getColumn('name')?.getFirstSortDir()).toBe('asc');
    const defaults = first({ defaultColumn: { sortDescFirst: true } });
    expect(defaults.getColumn('name')?.getFirstSortDir()).toBe('desc');
  });

  it('ignores filter and sort state for columns the table does not have', () => {
    const columns: Columns = [
      { accessorKey: 'name', enableSorting: false },
      { accessorKey: 'team' },
      { accessorKey: 'age', filterFn: atLeast },
    ];
    const ours = setup({ columns });
    const ref = reference(people, columns);
    for (const table of [ours.table, ref]) {
      table.setColumnFilters([
        { id: 'removed', value: 'x' },
        { id: 'age', value: 26 },
      ]);
      table.setSorting([
        { id: 'removed', desc: true },
        { id: 'name', desc: true },
        { id: 'team', desc: false },
      ]);
    }
    const query = ours.engine.query.get();
    expect(query.filters ?? []).toEqual([]);
    expect(query.customFilters).toHaveLength(1);
    expect(query.sorting).toEqual([{ columnId: 'team', desc: false }]);
    expect(ours.ids()).toEqual(ref.getRowModel().rows.map((row) => row.id));
    const disabled = setup({ columns, table: { enableSorting: false } });
    disabled.table.setSorting([{ id: 'team', desc: false }]);
    expect(disabled.engine.query.get().sorting).toEqual([]);
  });
});

describe('registered functions in the worker (v8)', () => {
  // The functions read only the column value: `dependsOn: []` lets them run in the worker.
  const valueOnly = { engine: { dependsOn: [] } };
  const registeredColumns: Columns = [
    { accessorKey: 'name', sortingFn: sortBy('exactAlphanumeric'), meta: valueOnly },
    { accessorKey: 'team', filterFn: filterBy('inContextTeams'), meta: valueOnly },
    {
      accessorKey: 'age',
      filterFn: filterBy('atLeast'),
      sortingFn: sortBy('byLength'),
      meta: valueOnly,
    },
  ];

  function workerSetup(columns: Columns, context?: unknown, data = randomPeople(600, 3)) {
    const extension = createTableWorkerExtension({
      columns,
      filterFns,
      sortingFns,
      globalFilterFn: 'nameOrTeam',
      getRowId: (row) => String(row.id),
    });
    return setup({
      data,
      columns,
      globalFilterFn: filterBy('nameOrTeam'),
      extensions: [engineFunctions({ context })],
      engine: {
        execution: { worker: () => createInlineWorker({ extension }), workerThreshold: 10 },
      },
    });
  }

  it('runs registered filter, global filter and sort functions in the worker', async () => {
    const context = { teams: ['red', 'gold'] };
    const ours = workerSetup(registeredColumns, context);
    const main = setup({
      data: randomPeople(600, 3),
      columns: registeredColumns,
      globalFilterFn: filterBy('nameOrTeam'),
      extensions: [engineFunctions({ context })],
      engine: { execution: { mode: 'sync' } },
    });
    for (const sorting of [[{ id: 'name', desc: true }], [{ id: 'age', desc: false }]]) {
      for (const table of [ours.table, main.table]) {
        table.setColumnFilters([
          { id: 'team', value: true },
          { id: 'age', value: '18' },
        ]);
        table.setGlobalFilter({ text: 'a' });
        table.setSorting(sorting);
      }
      await settle(ours.engine);
      expect(ours.engine.query.getState().location).toBe('worker');
      expect(ours.ids()).toEqual(main.ids());
    }
  });

  it('orders like TanStack with its own alphanumeric registered by name, in the worker', async () => {
    const data = randomPeople(600, 3);
    const ours = workerSetup(registeredColumns, undefined, data);
    const ref = reference(data, registeredColumns);
    ours.table.setSorting([{ id: 'name', desc: false }]);
    ref.setSorting([{ id: 'name', desc: false }]);
    await settle(ours.engine);
    expect(ours.engine.query.getState().location).toBe('worker');
    expect(ours.ids()).toEqual(ref.getRowModel().rows.map((row) => row.id));
  });

  it('recomputes when the context changes', async () => {
    const red = workerSetup(registeredColumns, { teams: ['red'] });
    red.table.setColumnFilters([{ id: 'team', value: true }]);
    await settle(red.engine);
    const blue = workerSetup(registeredColumns, { teams: ['blue'] });
    blue.table.setColumnFilters([{ id: 'team', value: true }]);
    await settle(blue.engine);
    expect(red.ids().length).toBeGreaterThan(0);
    expect(blue.ids().some((id) => red.ids().includes(id))).toBe(false);
  });

  it('recomputes functions on declared fields after an update, in the worker', async () => {
    const columns: Columns = [
      {
        accessorKey: 'name',
        filterFn: filterBy('notBlue'),
        sortingFn: sortBy('byAge'),
        meta: { engine: { dependsOn: ['team', 'age'] } },
      },
      { accessorKey: 'team' },
      { accessorKey: 'age' },
    ];
    const ours = workerSetup(columns);
    const main = setup({
      data: randomPeople(600, 3),
      columns,
      engine: { execution: { mode: 'sync' } },
    });
    const run = async (desc: boolean) => {
      for (const { table } of [ours, main]) {
        table.setColumnFilters([{ id: 'name', value: true }]);
        table.setSorting([{ id: 'name', desc }]);
      }
      await settle(ours.engine);
      expect(ours.engine.query.getState().location).toBe('worker');
      expect(ours.ids()).toEqual(main.ids());
    };
    await run(false);
    const [first, second] = ours.ids();
    if (first === undefined || second === undefined) throw new Error('Expected rows.');
    for (const { engine } of [ours, main]) {
      engine.data.update(first, { team: 'blue' });
      engine.data.update(second, { age: 99 });
    }
    await settle(ours.engine);
    expect(ours.ids()).toEqual(main.ids());
    expect(ours.ids()).not.toContain(first);
    // A new query runs in the worker on the updated replica.
    await run(true);
  });

  it('runs functions with undeclared fields on the main thread and says why', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const ours = workerSetup([
      { accessorKey: 'name', filterFn: filterBy('notBlue') },
      { accessorKey: 'team' },
      { accessorKey: 'age' },
    ]);
    ours.table.setColumnFilters([{ id: 'name', value: true }]);
    await settle(ours.engine);
    expect(ours.engine.query.getState().location).toBe('main');
    const [first] = ours.ids();
    if (first === undefined) throw new Error('Expected rows.');
    ours.engine.data.update(first, { team: 'blue' });
    expect(ours.ids()).not.toContain(first);
    expect(ours.ids().every((id) => ours.engine.data.get(id)?.team !== 'blue')).toBe(true);
    expect(warn.mock.calls.some(([message]) => String(message).includes('are unknown'))).toBe(true);
  });

  it('falls back to the main thread for inline functions and says why once', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const ours = workerSetup([
      { accessorKey: 'name' },
      { accessorKey: 'team' },
      { accessorKey: 'age', filterFn: inlineAtLeast },
    ]);
    ours.table.setColumnFilters([{ id: 'age', value: 50 }]);
    await settle(ours.engine);
    expect(ours.engine.query.getState().location).toBe('main');
    expect(ours.ids().every((id) => (ours.engine.data.get(id)?.age ?? -1) >= 50)).toBe(true);
    expect(warn.mock.calls.some(([message]) => String(message).includes('inline function'))).toBe(
      true,
    );
  });

  it('keeps built-in filters and sorts in the worker without custom stages', async () => {
    const ours = workerSetup([
      { accessorKey: 'name' },
      { accessorKey: 'team', filterFn: 'equalsString' },
      { accessorKey: 'age' },
    ]);
    ours.table.setColumnFilters([{ id: 'team', value: 'red' }]);
    ours.table.setSorting([{ id: 'age', desc: false }]);
    await settle(ours.engine);
    expect(ours.engine.query.getState().location).toBe('worker');
    expect(ours.engine.query.get().customFilters).toBeUndefined();
  });
});
