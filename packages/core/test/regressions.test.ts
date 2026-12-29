import { describe, expect, it } from 'vitest';

import { createGridEngine, isGridEngineError } from '../src';
import type { EngineQuery } from '../src';
import { createInlineWorker } from '../src/worker';
import { makePeople, visibleIds, waitFor } from './helpers';
import type { Person } from './helpers';

interface Sale {
  id: number;
  region: string;
  status: string;
  amount: number;
}

/** Runs `mutate` exactly when the time-sliced run yields for the first time. */
async function atFirstYield<T>(run: () => Promise<T>, mutate: () => void): Promise<T> {
  const host: { scheduler?: { yield?: () => Promise<void> } } = globalThis;
  const previous = host.scheduler;
  let fired = false;
  host.scheduler = {
    yield: async () => {
      if (!fired) {
        fired = true;
        mutate();
      }
    },
  };
  try {
    const result = await run();
    expect(fired).toBe(true);
    return result;
  } finally {
    host.scheduler = previous;
  }
}

const sales = (): Sale[] => [
  { id: 1, region: 'A', status: 'open', amount: 10 },
  { id: 2, region: 'A', status: 'open', amount: 5 },
  { id: 3, region: 'B', status: 'open', amount: 7 },
];

describe('regressions', () => {
  it('updates group sums when a row leaves the filter through a filter-only column', () => {
    const engine = createGridEngine<Sale>({
      data: sales(),
      query: {
        filters: [{ columnId: 'status', operator: 'equals', value: 'open' }],
        grouping: ['region'],
        aggregations: { amount: 'sum' },
      },
    });
    engine.data.update(1, { status: 'closed' });
    const a = engine.access.rows.getRange(0, 2).find((row) => row.groupingValue === 'A');
    expect(a?.leafCount).toBe(1);
    expect(a?.getValue('amount')).toBe(5);
    engine.data.update(1, { status: 'open' });
    expect(
      engine.access.rows
        .getRange(0, 2)
        .find((row) => row.groupingValue === 'A')
        ?.getValue('amount'),
    ).toBe(15);
  });

  it('does not apply changes made during a worker run twice to group sums', async () => {
    const data = Array.from({ length: 2000 }, (_, i) => ({
      id: i,
      region: i % 2 ? 'A' : 'B',
      status: 'open',
      amount: 1,
    }));
    const engine = createGridEngine<Sale>({
      data,
      execution: { worker: createInlineWorker, workerThreshold: 100 },
    });
    const pending = engine.query.execute({
      sorting: [{ columnId: 'id' }],
      grouping: ['region'],
      aggregations: { amount: 'sum' },
    });
    engine.data.update(1, { amount: 101 });
    await pending;
    const a = engine.access.rows.getRange(0, 2).find((row) => row.groupingValue === 'A');
    expect(a?.getValue('amount')).toBe(1000 - 1 + 101);
  });

  it('does not apply changes made during a time-sliced run twice to group sums', async () => {
    const data = Array.from({ length: 30_000 }, (_, i) => ({
      id: i,
      region: i % 2 ? 'A' : 'B',
      status: 'open',
      amount: 1,
    }));
    const engine = createGridEngine<Sale>({
      data,
      execution: { asyncThreshold: 10_000, scheduler: { sliceMs: 0 } },
    });
    await atFirstYield(
      () =>
        engine.query.execute({
          sorting: [{ columnId: 'amount', desc: true }],
          grouping: ['region'],
          aggregations: { amount: 'sum' },
        }),
      () => {
        engine.data.update(1, { amount: 101 });
        engine.data.delete(3);
      },
    );
    const a = engine.access.rows.getRange(0, 2).find((row) => row.groupingValue === 'A');
    expect(a?.getValue('amount')).toBe(15_000 - 2 + 101);
    expect(a?.leafCount).toBe(14_999);
  });

  it('answers a worker query on the main thread when the replica is reset meanwhile', async () => {
    const data = makePeople(500, 3);
    const engine = createGridEngine<Person>({
      data,
      execution: { worker: createInlineWorker, workerThreshold: 10 },
    });
    const pending = engine.query.execute({
      filters: [{ columnId: 'age', operator: 'lt', value: 25 }],
    });
    engine.data.replace([...data].reverse());
    const result = await pending;
    expect(result.location).toBe('main');
    expect(engine.query.getState().status).toBe('idle');
    expect(visibleIds(engine).every((id) => (engine.data.get(id)?.age ?? 0) < 25)).toBe(true);
  });

  it('serializes two filters on the same column for the worker', async () => {
    const data = makePeople(500, 4);
    const query = {
      filters: [
        { columnId: 'age', operator: 'gte' as const, value: 30 },
        { columnId: 'age', operator: 'lt' as const, value: 35 },
      ],
    };
    const worker = createGridEngine<Person>({
      data,
      execution: { worker: createInlineWorker, workerThreshold: 10 },
    });
    const main = createGridEngine<Person>({ data, execution: { mode: 'sync' } });
    await worker.query.execute(query);
    main.query.set(query);
    expect(visibleIds(worker).length).toBeGreaterThan(0);
    expect(visibleIds(worker)).toEqual(visibleIds(main));
  });

  it('rolls back a failed replace without diff', () => {
    const engine = createGridEngine<{ id: number }>({ data: [{ id: 1 }, { id: 2 }] });
    expect(() => engine.data.replace([{ id: 3 }, { id: 3 }], { diff: false })).toThrow(
      expect.toSatisfy((error) => isGridEngineError(error, 'DUPLICATE_ID')),
    );
    expect(engine.data.size).toBe(2);
    expect(visibleIds(engine)).toEqual([1, 2]);
    engine.data.insert({ id: 9 });
    expect(visibleIds(engine)).toEqual([1, 2, 9]);
  });

  it('ignores a remote response for a query that was left (A → B → A)', async () => {
    const resolvers = new Map<string, (rows: { id: number; value: string }[]) => void>();
    const engine = createGridEngine<{ id: number; value: string }>({
      remote: {
        dataSource: {
          capabilities: { filtering: true },
          fetch: (query) =>
            new Promise((resolve) =>
              resolvers.set(String(query.filters[0]?.value), (rows) => resolve({ rows })),
            ),
        },
      },
    });
    const a = { filters: [{ columnId: 'v', operator: 'equals' as const, value: 'a' }] };
    const b = { filters: [{ columnId: 'v', operator: 'equals' as const, value: 'b' }] };
    engine.query.set(a);
    await waitFor(() => resolvers.has('a'));
    resolvers.get('a')?.([{ id: 1, value: 'a' }]);
    await waitFor(() => visibleIds(engine).length === 1);
    engine.query.set(b);
    engine.query.set(a);
    resolvers.get('b')?.([{ id: 2, value: 'b' }]);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(visibleIds(engine)).toEqual([1]);
    expect(engine.query.getState().status).toBe('idle');
  });

  it('survives rows deleted during a time-sliced sort', async () => {
    const engine = createGridEngine<Person>({
      data: makePeople(20_000, 5),
      execution: { asyncThreshold: 1000, scheduler: { sliceMs: 0 } },
    });
    await atFirstYield(
      () => engine.query.execute({ sorting: [{ columnId: 'score' }] }),
      // Rows from the last chunk: their sort keys are read after the first yield.
      () => engine.data.delete([19_997, 19_998, 19_999]),
    );
    expect(engine.query.getState().status).toBe('idle');
    expect(engine.access.rows.getCount()).toBe(19_997);
  });

  it('replaces rows without ids using the same running index as insert', () => {
    const engine = createGridEngine<{ name: string }>({
      data: [{ name: 'a' }, { name: 'b' }, { name: 'c' }],
    });
    engine.data.replace([{ name: 'a' }, { name: 'b' }, { name: 'c' }]);
    expect(engine.data.getRootData().map((row) => row.name)).toEqual(['a', 'b', 'c']);
  });

  it('moves a row to its new parent on replace', () => {
    interface Node {
      id: number;
      parentId: number | null;
    }
    const engine = createGridEngine<Node>({
      data: [
        { id: 1, parentId: null },
        { id: 2, parentId: null },
        { id: 3, parentId: 1 },
      ],
      tree: { getParentId: (row) => row.parentId },
    });
    engine.data.replace([
      { id: 1, parentId: null },
      { id: 2, parentId: null },
      { id: 3, parentId: 2 },
    ]);
    expect(engine.data.getChildren(1)).toEqual([]);
    expect(engine.data.getChildren(2).map((row) => row.id)).toEqual([3]);
  });

  it('does not keep data read inside a rolled-back batch', () => {
    const engine = createGridEngine<{ id: number }>({ data: [{ id: 1 }] });
    expect(() =>
      engine.data.batch(() => {
        engine.data.insert({ id: 2 });
        engine.data.getRootData();
        throw new Error('abort');
      }),
    ).toThrow('abort');
    expect(engine.data.getRootData().map((row) => row.id)).toEqual([1]);
  });

  it('rolls back a failing nested operation when the outer batch continues', () => {
    const engine = createGridEngine<{ id: number }>({ data: [{ id: 1 }, { id: 2 }, { id: 3 }] });
    engine.data.batch(() => {
      engine.data.insert({ id: 4 });
      expect(() => engine.data.delete([1, 999])).toThrow('No row');
    });
    expect(engine.data.has(1)).toBe(true);
    expect(visibleIds(engine)).toEqual([1, 2, 3, 4]);
  });

  it('recomputes a column filterFn when only another field of the row changes', () => {
    let calls = 0;
    const openOnly = (_value: unknown, _filter: unknown, row: Sale) => {
      calls++;
      return row.status === 'open';
    };
    const query = { filters: [{ columnId: 'region', value: true }] };
    // Undeclared: the predicate depends on the whole row.
    const whole = createGridEngine<Sale>({
      data: sales(),
      columns: [{ id: 'region', filterFn: openOnly }],
      query,
    });
    whole.data.update(2, { status: 'closed' });
    expect(visibleIds(whole)).toEqual([1, 3]);
    // Declared: the key's field plus `dependsOn`; other fields keep the cached outcome.
    const declared = createGridEngine<Sale>({
      data: sales(),
      columns: [{ id: 'region', filterFn: openOnly, dependsOn: ['status'] }],
      query,
    });
    declared.data.update(2, { status: 'closed' });
    expect(visibleIds(declared)).toEqual([1, 3]);
    calls = 0;
    declared.data.update(1, { amount: 99 });
    expect(calls).toBe(0);
    declared.data.update(1, { status: 'closed' });
    expect(calls).toBe(1);
    expect(visibleIds(declared)).toEqual([3]);
  });

  it('keeps Date columns on the main thread', async () => {
    interface Event {
      id: number;
      at: Date;
    }
    const data: Event[] = Array.from({ length: 200 }, (_, i) => ({
      id: i,
      at: new Date(2020, 0, 1 + i),
    }));
    const engine = createGridEngine<Event>({
      data,
      execution: { worker: createInlineWorker, workerThreshold: 10 },
    });
    const result = await engine.query.execute({
      filters: [{ columnId: 'at', operator: 'contains', value: '2020' }],
    });
    expect(result.location).toBe('main');
    expect(engine.access.rows.getCount()).toBe(
      data.filter((row) => String(row.at).includes('2020')).length,
    );
  });
});

describe('column definitions that change under a query', () => {
  interface Item {
    id: number;
    up: number;
    down: number;
  }
  const items = (count: number): Item[] =>
    Array.from({ length: count }, (_, i) => ({ id: i, up: i, down: count - i }));
  const query: EngineQuery<Item> = {
    filters: [{ columnId: 'value', operator: 'lt', value: 20 }],
    sorting: [{ columnId: 'value' }],
  };

  it('recomputes the active query', () => {
    const engine = createGridEngine<Item>({
      data: items(100),
      columns: [{ id: 'value', accessorKey: 'up' }],
      query,
    });
    expect(visibleIds(engine)[0]).toBe(0);
    engine.access.columns.setColumns([{ id: 'value', accessorKey: 'down' }]);
    expect(engine.access.rows.getCount()).toBe(19);
    expect(visibleIds(engine)[0]).toBe(99);
  });

  it('sends the new values to the worker', async () => {
    const engine = createGridEngine<Item>({
      data: items(2000),
      columns: [{ id: 'value', accessorKey: 'up' }],
      execution: { worker: createInlineWorker, workerThreshold: 1000 },
    });
    await engine.query.execute(query);
    engine.query.set({});
    engine.access.columns.setColumns([{ id: 'value', accessorKey: 'down' }]);
    const result = await engine.query.execute(query);
    expect(result.location).toBe('worker');
    expect(visibleIds(engine)[0]).toBe(1999);
  });

  it('starts a time-sliced run over', async () => {
    const engine = createGridEngine<Item>({
      data: items(30_000),
      columns: [{ id: 'value', accessorKey: 'up' }],
      execution: { asyncThreshold: 1000, scheduler: { sliceMs: 0 } },
    });
    await atFirstYield(
      () => engine.query.execute(query),
      () => engine.access.columns.setColumns([{ id: 'value', accessorKey: 'down' }]),
    );
    expect(engine.access.rows.getCount()).toBe(19);
    expect(visibleIds(engine)[0]).toBe(29_999);
  });
});

describe('runs that end early', () => {
  it('rejects a task scheduled with an aborted signal', async () => {
    const engine = createGridEngine<Person>();
    const signal = AbortSignal.abort(new Error('too late'));
    await expect(engine.execution.schedule(() => 1, { signal }).promise).rejects.toThrow(
      'too late',
    );
  });

  it('settles whenIdle when the engine is destroyed', async () => {
    const engine = createGridEngine<Person>({
      data: makePeople(2000),
      execution: { asyncThreshold: 1000 },
    });
    engine.query.set({ sorting: [{ columnId: 'name' }] });
    const idle = engine.execution.whenIdle();
    engine.destroy();
    await expect(idle).resolves.toBeUndefined();
  });

  it.each([
    ['worker', { worker: createInlineWorker, workerThreshold: 1000 }],
    ['main thread', { asyncThreshold: 1000 }],
  ])('reports a predicate that throws on the %s path like a sync query', async (_, execution) => {
    const errors: unknown[] = [];
    const engine = createGridEngine<Person>({
      data: makePeople(2000),
      execution,
      onError: (error) => errors.push(error),
    });
    const run = engine.query.execute({
      filters: [{ columnId: 'age', operator: 'gt', value: 20 }],
      customFilters: [
        {
          key: 'throws',
          predicate: () => {
            throw new Error('broken predicate');
          },
        },
      ],
    });
    await expect(run).rejects.toMatchObject({ code: 'QUERY' });
    expect(engine.query.getState().status).toBe('error');
    expect(errors).toHaveLength(1);
  });
});

describe('a column that changes how it is processed', () => {
  interface Item {
    id: number;
    value: number;
  }
  const items: Item[] = Array.from({ length: 10 }, (_, id) => ({ id, value: id }));
  const ascending = (a: unknown, b: unknown) => Number(a) - Number(b);
  const descending = (a: unknown, b: unknown) => Number(b) - Number(a);

  it('sorts again when only sortingFn changes', () => {
    const engine = createGridEngine<Item>({
      data: items,
      columns: [{ id: 'value', accessorKey: 'value', sortingFn: ascending }],
      query: { sorting: [{ columnId: 'value' }] },
    });
    expect(visibleIds(engine)[0]).toBe(0);
    engine.access.columns.setColumns([
      { id: 'value', accessorKey: 'value', sortingFn: descending },
    ]);
    expect(visibleIds(engine)[0]).toBe(9);
  });

  it('filters again when only filterFn changes', () => {
    const engine = createGridEngine<Item>({
      data: items,
      columns: [{ id: 'value', accessorKey: 'value', filterFn: (value) => Number(value) < 3 }],
      query: { filters: [{ columnId: 'value', value: true }] },
    });
    expect(engine.access.rows.getCount()).toBe(3);
    engine.access.columns.setColumns([
      { id: 'value', accessorKey: 'value', filterFn: (value) => Number(value) < 5 },
    ]);
    expect(engine.access.rows.getCount()).toBe(5);
  });

  it('aggregates again when only aggregationFn changes', () => {
    const engine = createGridEngine<Item & { group: string }>({
      data: items.map((item) => ({ ...item, group: 'a' })),
      columns: [{ id: 'value', accessorKey: 'value', aggregationFn: 'sum' }],
      query: { grouping: ['group'] },
    });
    expect(engine.access.cells.getValueAt(0, 0)).toBe(45);
    engine.access.columns.setColumns([{ id: 'value', accessorKey: 'value', aggregationFn: 'max' }]);
    expect(engine.access.cells.getValueAt(0, 0)).toBe(9);
  });

  it('keeps the result when nothing that affects it changes', () => {
    const column = { id: 'value', accessorKey: 'value', sortingFn: ascending };
    const engine = createGridEngine<Item>({
      data: items,
      columns: [column],
      query: { sorting: [{ columnId: 'value' }] },
    });
    const runs = engine.getMetrics().queries.full;
    engine.access.columns.setColumns([{ ...column, size: 80, meta: { label: 'Value' } }]);
    expect(engine.getMetrics().queries.full).toBe(runs);
  });
});

describe('a worker that fails', () => {
  /** A worker whose script never loads: it swallows messages, then fires `error`. */
  function brokenWorker() {
    const listeners = new Map<string, (event: { type: string; data?: unknown }) => void>();
    return {
      fail: () => listeners.get('error')?.({ type: 'error' }),
      worker: {
        postMessage: () => undefined,
        addEventListener: (type: string, listener: (event: { data?: unknown }) => void) => {
          listeners.set(type, listener);
        },
        removeEventListener: (type: string) => {
          listeners.delete(type);
        },
      },
    };
  }
  const query: EngineQuery<Person> = { sorting: [{ columnId: 'name' }] };

  it('answers the running query on the main thread and reports the failure once', async () => {
    const errors: unknown[] = [];
    const { worker, fail } = brokenWorker();
    const engine = createGridEngine<Person>({
      data: makePeople(2000),
      execution: { worker: () => worker, workerThreshold: 1000 },
      onError: (error) => errors.push(error),
    });
    const run = engine.query.execute(query);
    fail();
    await expect(run).resolves.toMatchObject({ location: 'main' });
    expect(engine.access.rows.getCount()).toBe(2000);
    expect(engine.query.getState().status).toBe('idle');
    expect(errors).toHaveLength(1);
    expect(isGridEngineError(errors[0], 'WORKER')).toBe(true);
  });

  it('is not used again', async () => {
    const { worker, fail } = brokenWorker();
    const engine = createGridEngine<Person>({
      data: makePeople(2000),
      execution: { worker: () => worker, workerThreshold: 1000 },
      onError: () => undefined,
    });
    fail();
    await expect(engine.query.execute(query)).resolves.toMatchObject({ location: 'main' });
  });
});
