// @vitest-environment jsdom
import { createGridEngine } from '@grid-engine/core';
import type { ColumnDef, Table } from '@tanstack/react-table';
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

const columns: ColumnDef<Item>[] = [
  { accessorKey: 'name', header: 'Name' },
  { accessorKey: 'score', header: 'Score' },
];

let current: Table<Item> | undefined;

function Grid({ engine }: { engine: ReturnType<typeof createGridEngine<Item>> }) {
  const table = useEngineTable<Item>(engine, { columns });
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

describe('useEngineTable (v8)', () => {
  it('renders engine rows and follows table sorting state', () => {
    const engine = createGridEngine<Item>({ data: items });
    render(<Grid engine={engine} />);
    expect(rows()).toEqual(['one:30', 'two:10', 'three:20']);
    act(() => current?.setSorting([{ id: 'score', desc: true }]));
    expect(rows()).toEqual(['one:30', 'three:20', 'two:10']);
  });

  it('re-renders on engine mutations', () => {
    const engine = createGridEngine<Item>({ data: items });
    render(<Grid engine={engine} />);
    act(() => engine.data.delete(1));
    expect(rows()).toEqual(['two:10', 'three:20']);
  });

  it('gives the data to a new engine when the engine changes', () => {
    function DataGrid({ engine }: { engine: ReturnType<typeof createGridEngine<Item>> }) {
      const table = useEngineTable<Item>(engine, { columns, data: items });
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
    const engine = createGridEngine<Item>({ data: items });
    let table: Table<Item> | undefined;
    let rerender: (() => void) | undefined;

    function DefaultsGrid() {
      const [, setTick] = useState(0);
      const instance = useEngineTable<Item>(engine, {
        columns,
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
    const engine = createGridEngine<Item>({ execution: { mode: 'sync' } });
    const renders: string[][] = [];
    const published: string[][] = [];
    let table: Table<Item> | undefined;
    let replaceData: ((data: Item[]) => void) | undefined;

    function SyncGrid() {
      const [data, set] = useState(items);
      const instance = useEngineTable<Item>(engine, { columns, data, syncInRender: true });
      const ids = instance.getRowModel().rows.map((row) => row.id);
      renders.push(ids);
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
    expect(renders.at(-1)).toEqual(['1', '2', '3']);
    const before = renders.length;
    const publishedBefore = published.length;
    act(() => table?.setColumnFilters([{ id: 'name', value: 't' }]));
    // Every render after the change already shows the filtered rows: no stale render.
    const after = renders.slice(before);
    expect(after.length).toBeGreaterThan(0);
    for (const ids of after) expect(ids).toEqual(['2', '3']);
    // One commit (StrictMode renders twice, effects publish once per commit here).
    expect(published.slice(publishedBefore)).toEqual([['2', '3']]);

    const dataBefore = renders.length;
    act(() => replaceData?.([...items, { id: 4, name: 'ten', score: 1 }]));
    for (const ids of renders.slice(dataBefore)) expect(ids).toEqual(['2', '3', '4']);
  });
});
