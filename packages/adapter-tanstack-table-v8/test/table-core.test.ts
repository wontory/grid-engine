import { createGridEngine } from '@grid-engine/core';
import {
  createTable,
  functionalUpdate,
  getCoreRowModel,
  getSortedRowModel,
} from '@tanstack/table-core';
import type { TableState, Updater } from '@tanstack/table-core';
import { describe, expect, it } from 'vitest';

import {
  createEngineTableOptions,
  createTableSync,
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

const TEAMS = ['red', 'blue'];

const items: Item[] = Array.from({ length: 30 }, (_, i) => ({
  id: i,
  name: `item${i}`,
  team: TEAMS[i % TEAMS.length] ?? 'red',
  score: (i * 13) % 31,
}));

const columns = [
  { accessorKey: 'name', header: 'Name' },
  { accessorKey: 'team', header: 'Team' },
  { accessorKey: 'score', header: 'Score', aggregationFn: 'sum' as const },
];

/** Vanilla v8 table with self-managed state, as in TanStack's framework-agnostic examples. */
function vanillaTable(mode: 'engine' | 'compatibility') {
  const engine = createGridEngine<Item>({ data: items, columns: toEngineColumns<Item>(columns) });
  let state: Partial<TableState> = {};
  let sync: (() => void) | undefined;
  const options = () => ({
    columns: mode === 'engine' ? withEngineAccessors(columns, engine) : columns,
    getCoreRowModel: getCoreRowModel<Item>(),
    getSortedRowModel: mode === 'compatibility' ? getSortedRowModel<Item>() : undefined,
    ...createEngineTableOptions(engine, { mode }),
    state,
    renderFallbackValue: null,
    onStateChange: (updater: Updater<TableState>) => {
      state = functionalUpdate(updater, table.getState());
      table.setOptions((previous) => ({ ...previous, ...options() }));
      sync?.();
    },
  });
  const table = createTable<Item>(options());
  state = table.initialState;
  table.setOptions((previous) => ({ ...previous, ...options() }));
  sync = createTableSync(engine, table, { mode });
  sync();
  const refresh = () => table.setOptions((previous) => ({ ...previous, ...options() }));
  return { engine, table, sync, refresh };
}

describe('TanStack Table v8 adapter — engine mode', () => {
  it('renders engine rows and maps sorting state', () => {
    const { table } = vanillaTable('engine');
    expect(table.getRowModel().rows).toHaveLength(30);
    expect(table.getRowModel().rows[0]?.original).toBe(items[0]);
    table.setSorting([{ id: 'score', desc: true }]);
    const scores = table.getRowModel().rows.map((row) => row.getValue<number>('score'));
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });

  it('shows grouped rows with aggregates and expands them through table state', () => {
    const { table, refresh } = vanillaTable('engine');
    table.setGrouping(['team']);
    refresh();
    const groups = table.getRowModel().rows;
    expect(groups).toHaveLength(2);
    expect(groups[0]?.getIsGrouped()).toBe(true);
    expect(groups[0]?.getValue('score')).toBe(
      items
        .filter((item) => item.team === groups[0]?.groupingValue)
        .reduce((sum, item) => sum + item.score, 0),
    );
    groups[0]?.toggleExpanded();
    refresh();
    expect(table.getRowModel().rows).toHaveLength(
      2 + (getEngineRowView(groups[0]?.original)?.leafCount ?? 0),
    );
  });

  it('reflects engine mutations in the row model', () => {
    const { table, engine } = vanillaTable('engine');
    const id = engine.data.resolveId(table.getRowModel().rows[3]?.id ?? '');
    if (id === undefined) throw new Error('Row 3 is not an engine row.');
    engine.data.update(id, { name: 'edited' });
    expect(table.getRowModel().rows[3]?.getValue('name')).toBe('edited');
  });

  it('paginates in the engine only when asked to', () => {
    const { table, engine } = vanillaTable('engine');
    expect(engine.query.get().pagination).toBeUndefined();
    const sync = createTableSync(engine, table, { processing: { pagination: true } });
    table.setPagination({ pageIndex: 2, pageSize: 5 });
    sync();
    expect(table.getRowModel().rows.map((row) => row.id)).toEqual(['10', '11', '12', '13', '14']);
  });

  it('keeps the page count current as results change', () => {
    const { table, engine, sync } = vanillaTable('engine');
    expect(table.getPageCount()).toBe(3);
    table.setColumnFilters([{ id: 'team', value: 'red' }]);
    expect(table.getPageCount()).toBe(2);
    engine.data.delete([0, 2, 4, 6, 8, 10]);
    sync();
    expect(table.getPageCount()).toBe(1);
  });

  it('mirrors column pinning and sizing into engine column access', () => {
    const { table, engine } = vanillaTable('engine');
    table.setColumnPinning({ left: ['score'], right: [] });
    table.setColumnSizing({ name: 333 });
    expect(engine.access.columns.getRegion('left').columns.map((column) => column.id)).toEqual([
      'score',
    ]);
    expect(engine.access.columns.getById('name')?.size).toBe(333);
  });

  it('keeps existing table features such as row selection', () => {
    const { table } = vanillaTable('engine');
    table.getRowModel().rows[2]?.toggleSelected(true);
    expect(table.getState().rowSelection).toEqual({ '2': true });
  });

  it('reuses row objects for unchanged rows after a mutation', () => {
    const { table, engine } = vanillaTable('engine');
    const before = table.getRowModel().rows;
    engine.data.update(5, { score: 1000 });
    const after = table.getRowModel().rows;
    expect(after).not.toBe(before);
    expect(after[4]).toBe(before[4]);
    expect(after[5]).not.toBe(before[5]);
    expect(after[5]?.getValue('score')).toBe(1000);
  });

  it('reuses every row object when only the order changes', () => {
    const { table } = vanillaTable('engine');
    const before = new Set(table.getRowModel().rows);
    table.setSorting([{ id: 'score', desc: true }]);
    expect(table.getRowModel().rows.every((row) => before.has(row))).toBe(true);
  });

  it('infers the first sort direction without building the full row model', () => {
    const { table } = vanillaTable('engine');
    let built = 0;
    const original = table.getCoreRowModel.bind(table);
    table.getCoreRowModel = () => {
      built++;
      return original();
    };
    table.getColumn('score')?.toggleSorting();
    table.getColumn('name')?.getToggleSortingHandler()?.({});
    expect(built).toBe(0);
    expect(table.getColumn('score')?.getFirstSortDir()).toBe('desc');
    expect(table.getColumn('name')?.getFirstSortDir()).toBe('asc');
  });
});

describe('TanStack Table v8 adapter — compatibility mode', () => {
  it("keeps TanStack's own row models and reads data from the engine", () => {
    const { table, engine, refresh } = vanillaTable('compatibility');
    table.setSorting([{ id: 'name', desc: true }]);
    expect(table.getRowModel().rows[0]?.original.name).toBe('item29');
    engine.data.insert({ id: 99, name: 'item99', team: 'red', score: 1 });
    refresh();
    expect(table.getRowModel().rows[0]?.id).toBe('99');
  });
});
