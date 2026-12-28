import { createGridEngine } from '@grid-engine/core';
import {
  columnFilteringFeature,
  columnGroupingFeature,
  columnPinningFeature,
  columnSizingFeature,
  constructTable,
  createFilteredRowModel,
  createSortedRowModel,
  filterFn_includesString,
  rowExpandingFeature,
  rowPaginationFeature,
  rowSelectionFeature,
  rowSortingFeature,
  sortFn_alphanumeric,
  tableFeatures,
} from '@tanstack/table-core';
import { storeReactivityBindings } from '@tanstack/table-core/store-reactivity-bindings';
import { describe, expect, it } from 'vitest';

import {
  connectTableToEngine,
  createEngineTableOptions,
  engineCoreRowModel,
  getEngineRowKind,
  getEngineRowView,
  toEngineColumns,
  withEngineAccessors,
} from '../src';

interface Item {
  id: number;
  name: string;
  team: string;
  score: number;
}

const TEAMS = ['red', 'blue', 'green'];

const items: Item[] = Array.from({ length: 40 }, (_, i) => ({
  id: i,
  name: `item${i}`,
  team: TEAMS[i % TEAMS.length] ?? 'red',
  score: (i * 37) % 101,
}));

const columns = [
  { accessorKey: 'name', header: 'Name' },
  { accessorKey: 'team', header: 'Team' },
  { accessorKey: 'score', header: 'Score', aggregationFn: 'sum' },
] as const;

function engineTable() {
  const engine = createGridEngine<Item>({ data: items, columns: toEngineColumns<Item>(columns) });
  const features = tableFeatures({
    coreReactivityFeature: storeReactivityBindings(),
    columnFilteringFeature,
    rowSortingFeature,
    columnGroupingFeature,
    rowExpandingFeature,
    rowPaginationFeature,
    rowSelectionFeature,
    columnSizingFeature,
    columnPinningFeature,
    coreRowModel: engineCoreRowModel(engine),
  });
  const table = constructTable<typeof features, Item>({
    features,
    columns: withEngineAccessors([...columns], engine),
    initialState: { pagination: { pageIndex: 0, pageSize: 100 } },
    ...createEngineTableOptions(engine),
  });
  const disconnect = connectTableToEngine(engine, table);
  return { engine, table, disconnect };
}

const ids = (rows: ReadonlyArray<{ id: string }>) => rows.map((row) => row.id);

describe('TanStack Table v9 adapter — engine mode', () => {
  it('renders engine rows through the custom core row model', () => {
    const { table } = engineTable();
    expect(table.getRowModel().rows).toHaveLength(40);
    expect(table.getRowModel().rows[3]?.getValue('name')).toBe('item3');
    expect(table.getRowModel().rows[3]?.original).toBe(items[3]);
  });

  it('maps sorting and filtering state to engine queries', () => {
    const { table, engine } = engineTable();
    table.setSorting([{ id: 'score', desc: true }]);
    const scores = table.getRowModel().rows.map((row) => row.getValue<number>('score'));
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    table.setColumnFilters([{ id: 'team', value: 'red' }]);
    expect(table.getRowModel().rows.every((row) => row.original.team === 'red')).toBe(true);
    expect(engine.query.get().filters?.[0]?.columnId).toBe('team');
  });

  it('paginates in the engine and keeps the page count current', async () => {
    const { table } = engineTable();
    table.setPagination({ pageIndex: 1, pageSize: 10 });
    await Promise.resolve();
    expect(table.getPageCount()).toBe(4);
    expect(ids(table.getRowModel().rows)).toEqual(
      Array.from({ length: 10 }, (_, i) => String(10 + i)),
    );
  });

  it('shows grouped rows with aggregates and expands them through table state', () => {
    const { table } = engineTable();
    table.setGrouping(['team']);
    const groups = table.getRowModel().rows;
    expect(groups).toHaveLength(3);
    const red = groups.find((row) => row.groupingValue === 'red');
    expect(red?.getIsGrouped()).toBe(true);
    expect(getEngineRowKind(red?.original)).toBe('group');
    expect(red?.getValue('score')).toBe(
      items.filter((item) => item.team === 'red').reduce((sum, entry) => sum + entry.score, 0),
    );
    expect(red?.getCanExpand()).toBe(true);
    red?.toggleExpanded();
    expect(table.getRowModel().rows).toHaveLength(
      3 + (getEngineRowView(red?.original)?.leafCount ?? 0),
    );
    expect(table.getRowModel().rows[1]?.depth).toBe(1);
  });

  it('mirrors column pinning and sizing into engine column access', () => {
    const { table, engine } = engineTable();
    table.setColumnPinning({ start: ['score'], end: [] });
    table.setColumnSizing({ name: 333 });
    expect(engine.access.columns.getRegion('left').columns.map((column) => column.id)).toEqual([
      'score',
    ]);
    expect(engine.access.columns.getById('name')?.size).toBe(333);
  });

  it('keeps existing table features such as row selection', () => {
    const { table } = engineTable();
    table.getRowModel().rows[2]?.toggleSelected(true);
    expect(table.store.state.rowSelection).toEqual({ '2': true });
  });

  it('reuses row objects for unchanged rows after a mutation', () => {
    const { table, engine } = engineTable();
    const before = table.getRowModel().rows;
    engine.data.update(5, { score: 1000 });
    const after = table.getRowModel().rows;
    expect(after).not.toBe(before);
    expect(after[4]).toBe(before[4]);
    expect(after[5]).not.toBe(before[5]);
    expect(after[5]?.getValue('score')).toBe(1000);
  });

  it('reuses every row object when only the order changes', () => {
    const { table } = engineTable();
    const before = new Set(table.getRowModel().rows);
    table.setSorting([{ id: 'score', desc: true }]);
    expect(table.getRowModel().rows.every((row) => before.has(row))).toBe(true);
  });

  it('infers the first sort direction without building the full row model', () => {
    const { table } = engineTable();
    let built = 0;
    const original = table.getCoreRowModel.bind(table);
    table.getCoreRowModel = () => {
      built += 1;
      return original();
    };
    table.getColumn('score')?.toggleSorting();
    table.getColumn('name')?.getToggleSortingHandler()?.({});
    expect(built).toBe(0);
    expect(table.getColumn('score')?.getFirstSortDir()).toBe('desc');
    expect(table.getColumn('name')?.getFirstSortDir()).toBe('asc');
  });

  it('stops syncing after disconnect', () => {
    const { table, engine, disconnect } = engineTable();
    disconnect();
    table.setSorting([{ id: 'score', desc: true }]);
    expect(engine.query.get().sorting ?? []).toHaveLength(0);
  });
});

describe('TanStack Table v9 adapter — compatibility mode', () => {
  it("keeps TanStack's own row models and reads data from the engine", () => {
    const engine = createGridEngine<Item>({ data: items });
    const features = tableFeatures({
      coreReactivityFeature: storeReactivityBindings(),
      columnFilteringFeature,
      rowSortingFeature,
      filteredRowModel: createFilteredRowModel(),
      sortedRowModel: createSortedRowModel(),
      filterFns: { includesString: filterFn_includesString },
      sortFns: { alphanumeric: sortFn_alphanumeric },
    });
    const options = () => ({
      features,
      columns: [...columns],
      ...createEngineTableOptions(engine, { mode: 'compatibility' }),
    });
    const table = constructTable<typeof features, Item>(options());
    table.setColumnFilters([{ id: 'name', value: 'item1' }]);
    expect(table.getRowModel().rows.every((row) => row.original.name.includes('item1'))).toBe(true);
    engine.data.insert({ id: 99, name: 'item199', team: 'red', score: 1 });
    table.setOptions((previous) => ({ ...previous, ...options() }));
    expect(table.getRowModel().rows.some((row) => row.id === '99')).toBe(true);
  });
});
