import { describe, expect, it, vi } from 'vitest';

import type { DataSource, RemoteQuery } from '../src';
import { compareBasic, createGridEngine } from '../src';
import type { Person } from './helpers';
import { defined, makePeople, visibleIds, waitFor } from './helpers';

const people = makePeople(250, 5);

const personKeys: ReadonlySet<string> = new Set(['id', 'name', 'age', 'team', 'score']);

function isPersonKey(key: string): key is keyof Person {
  return personKeys.has(key);
}

function fieldOf(person: Person, columnId: string): unknown {
  return isPersonKey(columnId) ? person[columnId] : undefined;
}

function server(
  options: { delay?: number; capabilities?: DataSource<Person>['capabilities'] } = {},
) {
  const calls: RemoteQuery[] = [];
  const source: DataSource<Person> = {
    capabilities: options.capabilities ?? { filtering: true, sorting: true, pagination: true },
    fetch: async (query, context) => {
      calls.push(query);
      await new Promise((resolve) => setTimeout(resolve, options.delay ?? 5));
      if (context.signal.aborted) throw new DOMException('aborted', 'AbortError');
      let rows = people.slice();
      for (const filter of query.filters)
        rows = rows.filter((person) => fieldOf(person, filter.columnId) === filter.value);
      for (const rule of [...query.sorting].reverse()) {
        rows.sort(
          (a, b) =>
            compareBasic(fieldOf(a, rule.columnId), fieldOf(b, rule.columnId)) *
            (rule.desc ? -1 : 1),
        );
      }
      const totalCount = rows.length;
      if (query.pagination) {
        const start = query.pagination.pageIndex * query.pagination.pageSize;
        rows = rows.slice(start, start + query.pagination.pageSize);
      }
      return { rows, totalCount };
    },
  };
  return { source, calls };
}

describe('remote data', () => {
  it('runs capable stages remotely and the rest locally (hybrid)', async () => {
    const { source, calls } = server({ capabilities: { filtering: true } });
    const engine = createGridEngine<Person>({ remote: { dataSource: source } });
    await engine.query.execute({
      filters: [{ columnId: 'team', operator: 'equals', value: 'red' }],
      sorting: [{ columnId: 'age' }],
    });
    await engine.execution.whenIdle();
    expect(calls.at(-1)?.filters).toHaveLength(1);
    expect(calls.at(-1)?.sorting).toHaveLength(0);
    const ages = engine.access.rows
      .getRange(0, engine.access.rows.getCount())
      .map((row) => defined(row.data?.age, 'age'));
    expect(ages).toEqual([...ages].sort((a, b) => a - b));
    expect(engine.access.rows.getRange(0, 5).every((row) => row.data?.team === 'red')).toBe(true);
  });

  it('uses remote pagination only when nothing reorders locally', async () => {
    const { source, calls } = server();
    const engine = createGridEngine<Person>({ remote: { dataSource: source } });
    engine.query.set({
      sorting: [{ columnId: 'age' }],
      pagination: { pageIndex: 1, pageSize: 10 },
    });
    await engine.execution.whenIdle();
    expect(calls.at(-1)?.pagination).toEqual({ pageIndex: 1, pageSize: 10 });
    expect(engine.access.rows.getCount()).toBe(10);
    expect(engine.query.getRemoteTotalCount()).toBe(250);
  });

  it('deduplicates, caches and discards stale responses', async () => {
    const { source, calls } = server({ delay: 20 });
    const engine = createGridEngine<Person>({ remote: { dataSource: source } });
    await engine.execution.whenIdle();
    const red = { filters: [{ columnId: 'team', operator: 'equals' as const, value: 'red' }] };
    const blue = { filters: [{ columnId: 'team', operator: 'equals' as const, value: 'blue' }] };
    engine.query.set(red);
    engine.query.set(red);
    engine.query.set(blue);
    await engine.execution.whenIdle();
    expect(
      visibleIds(engine).every((id) => typeof id === 'number' && people[id]?.team === 'blue'),
    ).toBe(true);
    const metrics = engine.getMetrics().remote;
    expect(metrics.deduped).toBeGreaterThanOrEqual(1);
    expect(metrics.cancelled).toBeGreaterThanOrEqual(1);
    const before = calls.length;
    engine.query.set(red);
    await engine.execution.whenIdle();
    engine.query.set(blue);
    await engine.execution.whenIdle();
    expect(calls.length).toBe(before + 1);
    expect(engine.getMetrics().remote.cacheHits).toBeGreaterThanOrEqual(1);
  });

  it('reports data source errors', async () => {
    const onError = vi.fn<(error: unknown) => void>();
    const engine = createGridEngine<Person>({
      onError,
      remote: { dataSource: { fetch: async () => Promise.reject(new Error('offline')) } },
    });
    await engine.execution.whenIdle();
    expect(onError).toHaveBeenCalled();
    expect(engine.query.getState().status).toBe('error');
  });

  it('loads blocks on demand in range mode', async () => {
    const { source, calls } = server();
    const engine = createGridEngine<Person>({
      remote: { dataSource: source, mode: 'range', blockSize: 50, maxBlocks: 2 },
    });
    await waitFor(() => engine.access.rows.getCount() === 250);
    expect(engine.access.rows.getByIndex(0)?.kind).toBe('data');
    expect(engine.access.rows.getByIndex(120)?.kind).toBe('placeholder');
    engine.access.rows.ensureRange(100, 160);
    await engine.execution.whenIdle();
    expect(engine.access.rows.getByIndex(120)?.data?.id).toBe(120);
    expect(engine.access.rows.getByIndex(0)?.kind).toBe('placeholder');
    expect(calls.map((query) => query.pagination?.pageIndex)).toEqual([0, 2, 3]);

    engine.query.set({ sorting: [{ columnId: 'age', desc: true }] });
    await engine.execution.whenIdle();
    const ages = engine.access.rows.getRange(0, 50).map((row) => defined(row.data?.age, 'age'));
    expect(ages).toEqual([...ages].sort((a, b) => b - a));
  });
});
