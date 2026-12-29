// @vitest-environment jsdom
import { createGridEngine } from '@grid-engine/core';
import {
  columnFilteringFeature,
  rowExpandingFeature,
  rowSortingFeature,
  tableFeatures,
} from '@tanstack/react-table';
import type { ColumnDef, ReactTable } from '@tanstack/react-table';
import { act, cleanup, render, screen } from '@testing-library/react';
import { StrictMode, useEffect, useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { engineFunctions } from '../src/functions';
import type { EngineRow } from '../src/functions';
import { useEngineTable } from '../src/react';

interface Item {
  id: number;
  name: string;
  score: number;
}

const items: Item[] = [
  { id: 1, name: 'one', score: 30 },
  { id: 2, name: 'two', score: 10 },
  { id: 3, name: 'three', score: 20 },
];

const features = tableFeatures({ rowSortingFeature, rowExpandingFeature });
type Features = typeof features;
const columns: ColumnDef<Features, Item>[] = [
  { accessorKey: 'name', header: 'Name' },
  { accessorKey: 'score', header: 'Score' },
];

let current: ReactTable<Features, Item> | undefined;

function Grid({ engine }: { engine: ReturnType<typeof createGridEngine<Item>> }) {
  const table = useEngineTable<Features, Item>(engine, { features, columns });
  useEffect(() => {
    current = table;
  });
  return (
    <ul>
      {table.getRowModel().rows.map((row) => (
        <li key={row.id} data-testid="row">
          {row.getValue<string>('name')}:{row.getValue<number>('score')}
        </li>
      ))}
    </ul>
  );
}

const rows = () => screen.getAllByTestId('row').map((node) => node.textContent);

const atLeast = (row: EngineRow<Item>, columnId: string, value: number) =>
  Number(row.getValue(columnId)) >= value;
const functionExtensions = [engineFunctions<Item>()];

afterEach(() => {
  cleanup();
  current = undefined;
});

describe('useEngineTable (v9)', () => {
  it('renders engine rows and follows table sorting state', () => {
    const engine = createGridEngine<Item>({ data: items });
    render(<Grid engine={engine} />);
    expect(rows()).toEqual(['one:30', 'two:10', 'three:20']);
    act(() => current?.setSorting([{ id: 'score', desc: false }]));
    expect(rows()).toEqual(['two:10', 'three:20', 'one:30']);
    expect(engine.query.get().sorting).toEqual([{ columnId: 'score', desc: false }]);
  });

  it('re-renders on engine mutations', () => {
    const engine = createGridEngine<Item>({ data: items });
    render(<Grid engine={engine} />);
    act(() => engine.data.update(2, { name: 'TWO' }));
    expect(rows()).toContain('TWO:10');
    act(() => engine.data.insert({ id: 4, name: 'four', score: 0 }));
    expect(rows()).toHaveLength(4);
  });

  it('gives the data to a new engine when the engine changes', () => {
    function DataGrid({ engine }: { engine: ReturnType<typeof createGridEngine<Item>> }) {
      const table = useEngineTable<Features, Item>(engine, { features, columns, data: items });
      return table.getRowModel().rows.map((row) => <p key={row.id} data-testid="row" />);
    }
    const { rerender } = render(<DataGrid engine={createGridEngine<Item>()} />);
    expect(rows()).toHaveLength(3);
    const next = createGridEngine<Item>();
    rerender(<DataGrid engine={next} />);
    expect(next.data.size).toBe(3);
    act(() => next.data.delete(1));
    expect(rows()).toHaveLength(2);
  });

  it('does not destroy the engine on unmount', () => {
    const engine = createGridEngine<Item>({ data: items });
    const { unmount } = render(<Grid engine={engine} />);
    unmount();
    expect(engine.isDestroyed).toBe(false);
  });

  it("applies an inline defaultColumn and the table's sortDescFirst", () => {
    const filterFeatures = tableFeatures({ rowSortingFeature, columnFilteringFeature });
    type FilterFeatures = typeof filterFeatures;
    const filterColumns: ColumnDef<FilterFeatures, Item>[] = [
      { accessorKey: 'name', header: 'Name' },
      { accessorKey: 'score', header: 'Score' },
    ];
    const engine = createGridEngine<Item>({ data: items });
    let table: ReactTable<FilterFeatures, Item> | undefined;
    let rerender: (() => void) | undefined;

    function DefaultsGrid() {
      const [, setTick] = useState(0);
      const instance = useEngineTable<FilterFeatures, Item>(engine, {
        features: filterFeatures,
        columns: filterColumns,
        extensions: functionExtensions,
        defaultColumn: { filterFn: atLeast },
        sortDescFirst: true,
      });
      useEffect(() => {
        table = instance;
        rerender = () => setTick((tick) => tick + 1);
      });
      return (
        <ul>
          {instance.getRowModel().rows.map((row) => (
            <li key={row.id} data-testid="row">
              {row.getValue<string>('name')}:{row.getValue<number>('score')}
            </li>
          ))}
        </ul>
      );
    }

    render(<DefaultsGrid />);
    act(() => table?.setColumnFilters([{ id: 'score', value: 20 }]));
    expect(rows()).toEqual(['one:30', 'three:20']);
    expect(table?.getColumn('name')?.getFirstSortDir()).toBe('desc');
    // A new but equal defaultColumn object does not redefine the engine columns.
    const columnsVersion = engine.getVersion().columns;
    act(() => rerender?.());
    expect(engine.getVersion().columns).toBe(columnsVersion);
  });

  it('reflects new table state and data in the same render with syncInRender', () => {
    const filterFeatures = tableFeatures({ rowSortingFeature, columnFilteringFeature });
    type FilterFeatures = typeof filterFeatures;
    const filterColumns: ColumnDef<FilterFeatures, Item>[] = [
      { accessorKey: 'name', header: 'Name' },
      { accessorKey: 'score', header: 'Score' },
    ];
    const engine = createGridEngine<Item>({ execution: { mode: 'sync' } });
    const renders: { filter: unknown; ids: string[] }[] = [];
    const published: string[][] = [];
    let table: ReactTable<FilterFeatures, Item> | undefined;
    let replaceData: ((data: Item[]) => void) | undefined;

    function SyncGrid() {
      const [data, set] = useState(items);
      const instance = useEngineTable<FilterFeatures, Item>(engine, {
        features: filterFeatures,
        columns: filterColumns,
        data,
        syncInRender: true,
      });
      const ids = instance.getRowModel().rows.map((row) => row.id);
      renders.push({ filter: instance.store.state.columnFilters[0]?.value, ids });
      useEffect(() => {
        table = instance;
        replaceData = set;
        published.push(ids);
      }, [instance, set, ids]);
      return <span>{ids.join(',')}</span>;
    }

    render(
      <StrictMode>
        <SyncGrid />
      </StrictMode>,
    );
    expect(renders.at(-1)?.ids).toEqual(['1', '2', '3']);
    const before = renders.length;
    const publishedBefore = published.length;
    act(() => table?.setColumnFilters([{ id: 'name', value: 't' }]));
    // Every render after the change already shows the filtered rows: no stale render.
    const after = renders.slice(before);
    expect(after.length).toBeGreaterThan(0);
    for (const entry of after) expect(entry.ids).toEqual(['2', '3']);
    // One commit (StrictMode renders twice, effects publish once per commit here).
    expect(published.slice(publishedBefore)).toEqual([['2', '3']]);

    const dataBefore = renders.length;
    act(() => replaceData?.([...items, { id: 4, name: 'ten', score: 1 }]));
    for (const entry of renders.slice(dataBefore)) expect(entry.ids).toEqual(['2', '3', '4']);
  });
});
