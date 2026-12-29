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
    columns: mode === 'engine' ? withEngineAccessors(columns) : columns,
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
  return { engine, table, refresh };
}

describe('TanStack Table v8 adapter', () => {
  it('renders engine rows and maps sorting state (engine mode)', () => {
    const { table } = vanillaTable('engine');
    expect(table.getRowModel().rows).toHaveLength(30);
    expect(table.getRowModel().rows[0]?.original).toBe(items[0]);
    table.setSorting([{ id: 'score', desc: true }]);
    const scores = table.getRowModel().rows.map((row) => row.getValue<number>('score'));
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });

  it('groups and expands through table state (engine mode)', () => {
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

  it('keeps TanStack processing in compatibility mode', () => {
    const { table } = vanillaTable('compatibility');
    table.setSorting([{ id: 'name', desc: true }]);
    expect(table.getRowModel().rows[0]?.original.name).toBe('item29');
  });
});
