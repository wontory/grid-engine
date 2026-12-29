// @vitest-environment jsdom
import { createGridEngine } from '@grid-engine/core';
import type { GridEngine } from '@grid-engine/core';
import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import {
  createGridEngineContext,
  useEngineCell,
  useEngineDetailState,
  useEngineQuery,
  useEngineRow,
  useEngineRowCount,
  useEngineSnapshot,
  useGridEngine,
} from '../src';

interface Item {
  id: number;
  name: string;
  score: number;
}

const items = (): Item[] => [
  { id: 1, name: 'one', score: 1 },
  { id: 2, name: 'two', score: 2 },
  { id: 3, name: 'three', score: 3 },
];

afterEach(cleanup);

describe('React hooks', () => {
  it('creates an engine once and does not destroy it on unmount', () => {
    let created = 0;
    const { result, rerender, unmount } = renderHook(() =>
      useGridEngine(() => {
        created++;
        return createGridEngine<Item>({ data: items() });
      }),
    );
    const engine = result.current;
    rerender();
    expect(result.current).toBe(engine);
    expect(created).toBe(1);
    unmount();
    expect(engine.isDestroyed).toBe(false);
  });

  it('destroys on unmount when asked to, but survives a StrictMode remount', async () => {
    const { result, unmount } = renderHook(
      () =>
        useGridEngine(() => createGridEngine<Item>({ data: items() }), { destroyOnUnmount: true }),
      { reactStrictMode: true },
    );
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(result.current.isDestroyed).toBe(false);
    unmount();
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(result.current.isDestroyed).toBe(true);
  });

  it('re-renders only the cell that changed', () => {
    const engine = createGridEngine<Item>({ data: items() });
    const renders: Record<string, number> = {};
    function Cell({ id }: { id: number }) {
      const value = useEngineCell(engine, id, 'score');
      renders[id] = (renders[id] ?? 0) + 1;
      return <span data-testid={`cell-${id}`}>{String(value)}</span>;
    }
    render(
      <>
        <Cell id={1} />
        <Cell id={2} />
      </>,
    );
    act(() => engine.data.update(2, { score: 20 }));
    expect(screen.getByTestId('cell-2').textContent).toBe('20');
    expect(renders).toEqual({ 1: 1, 2: 2 });
    act(() => engine.data.update(2, { name: 'TWO' }));
    expect(renders[2]).toBe(2);
  });

  it('subscribes to a single row', () => {
    const engine = createGridEngine<Item>({ data: items() });
    const { result } = renderHook(() => useEngineRow(engine, 3));
    expect(result.current?.data?.name).toBe('three');
    act(() => engine.data.update(3, { name: 'THREE' }));
    expect(result.current?.data?.name).toBe('THREE');
  });

  it('applies queries and exposes counts and snapshots', () => {
    const engine = createGridEngine<Item>({ data: items() });
    function Probe({ min }: { min: number }) {
      useEngineQuery(engine, { filters: [{ columnId: 'score', operator: 'gte', value: min }] });
      const count = useEngineRowCount(engine);
      const snapshot = useEngineSnapshot(engine);
      return <span data-testid="probe">{`${count}:${String(snapshot.getIdAt(0))}`}</span>;
    }
    const { rerender } = render(<Probe min={2} />);
    expect(screen.getByTestId('probe').textContent).toBe('2:2');
    rerender(<Probe min={3} />);
    expect(screen.getByTestId('probe').textContent).toBe('1:3');
  });

  it('applies the query to a new engine when the engine changes', () => {
    const first = createGridEngine<Item>({ data: items() });
    const second = createGridEngine<Item>({ data: items() });
    const { rerender } = renderHook(
      ({ engine }) =>
        useEngineQuery(engine, { filters: [{ columnId: 'score', operator: 'gte', value: 2 }] }),
      { initialProps: { engine: first } },
    );
    expect(first.access.rows.getCount()).toBe(2);
    rerender({ engine: second });
    expect(second.access.rows.getCount()).toBe(2);
  });

  it('shares an engine through context', () => {
    const engine = createGridEngine<Item>({ data: items() });
    const { GridEngineProvider, useGridEngineContext } = createGridEngineContext<Item>();
    function Child() {
      const shared = useGridEngineContext();
      return <span data-testid="child">{shared.data.size}</span>;
    }
    render(
      <GridEngineProvider engine={engine}>
        <Child />
      </GridEngineProvider>,
    );
    expect(screen.getByTestId('child').textContent).toBe('3');
  });

  it('tracks detail loading state', async () => {
    let resolve: ((value: string) => void) | undefined;
    const engine: GridEngine<Item, string> = createGridEngine<Item, string>({
      data: items(),
      detail: {
        detailDataSource: { getDetail: () => new Promise<string>((settle) => (resolve = settle)) },
      },
    });
    const { result } = renderHook(() => useEngineDetailState(engine, 1));
    expect(result.current.status).toBe('idle');
    await act(async () => {
      void engine.expansion.loadDetail(1);
      await Promise.resolve();
    });
    expect(result.current.status).toBe('loading');
    await act(async () => {
      resolve?.('hello');
      await Promise.resolve();
    });
    expect(result.current).toMatchObject({ status: 'success', data: 'hello' });
  });
});
