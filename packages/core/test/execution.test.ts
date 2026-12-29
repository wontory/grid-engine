import { describe, expect, it } from 'vitest';

import { createGridEngine, isGridEngineError, Scheduler } from '../src';
import type { EngineColumn, NamedComparator } from '../src';
import { createInlineWorker } from '../src/worker';
import type { WorkerExtension } from '../src/worker';
import { makePeople, visibleIds } from './helpers';
import type { Person } from './helpers';

describe('scheduler', () => {
  it('runs by priority and cancels superseded keyed tasks', async () => {
    const scheduler = new Scheduler();
    const order: string[] = [];
    const a = scheduler.schedule(() => order.push('background'), { priority: 'background' });
    const b = scheduler.schedule(() => order.push('blocking'), { priority: 'user-blocking' });
    const first = scheduler.schedule(() => 'old', { key: 'q' });
    const second = scheduler.schedule(() => 'new', { key: 'q' });
    await expect(first.promise).rejects.toSatisfy((error) => isGridEngineError(error, 'STALE'));
    await expect(second.promise).resolves.toBe('new');
    await Promise.all([a.promise, b.promise]);
    expect(order).toEqual(['blocking', 'background']);
  });

  it('applies backpressure when the queue is full', async () => {
    const scheduler = new Scheduler({ maxQueue: 2 });
    const tasks = [0, 1, 2].map((i) =>
      scheduler.schedule(() => i, { priority: i === 0 ? 'background' : 'normal' }),
    );
    await expect(tasks[0]?.promise).rejects.toSatisfy((error) =>
      isGridEngineError(error, 'BACKPRESSURE'),
    );
    await expect(tasks[2]?.promise).resolves.toBe(2);
  });

  it('ignores a cancel after the task completed', async () => {
    const scheduler = new Scheduler();
    let signal: AbortSignal | undefined;
    const task = scheduler.schedule((ctx) => {
      signal = ctx.signal;
      return 1;
    });
    await expect(task.promise).resolves.toBe(1);
    task.cancel();
    expect(signal?.aborted).toBe(false);
    expect(scheduler.stats).toMatchObject({ completed: 1, cancelled: 0 });
  });

  it('time-slices generators and stops on cancel', async () => {
    const scheduler = new Scheduler({ sliceMs: 0 });
    let steps = 0;
    function* work(): Generator<void, number> {
      for (let i = 0; i < 1000; i++) {
        steps++;
        yield;
      }
      return steps;
    }
    const task = scheduler.schedule((ctx) => Scheduler.drive(work(), ctx));
    setTimeout(() => task.cancel(), 1);
    await expect(task.promise).rejects.toSatisfy((error) => isGridEngineError(error, 'CANCELLED'));
    expect(steps).toBeLessThan(1000);
  });
});

const contextQuery = (limit: number) => ({
  customFilters: [
    {
      key: 'min-age',
      predicate: (person: Person) => person.age >= Math.max(30, limit),
      dependsOn: ['age'],
      worker: { spec: { min: 30 }, fields: ['age'] },
    },
  ],
  sorting: [{ columnId: 'score', desc: true }],
  context: { key: `limit:${limit}`, value: limit },
});

const byLength = (a: unknown, b: unknown) => String(a).length - String(b).length;

describe('worker and async execution', () => {
  it('runs filter and sort in the worker and matches the main thread', async () => {
    const data = makePeople(3000, 21);
    const columns = [
      { id: 'team' },
      { id: 'age' },
      { id: 'score' },
      { id: 'name', sortingFn: 'basic' as const },
    ];
    const main = createGridEngine<Person>({ data, columns, execution: { mode: 'sync' } });
    const worker = createGridEngine<Person>({
      data,
      columns,
      execution: { worker: createInlineWorker, workerThreshold: 1000 },
    });
    const queries = [
      {
        filters: [{ columnId: 'team', operator: 'equals' as const, value: 'red' }],
        sorting: [{ columnId: 'age', desc: true }],
      },
      { globalFilter: 'ada', sorting: [{ columnId: 'score' }, { columnId: 'name' }] },
      { filters: [{ columnId: 'age', value: [30, 40] }] },
    ];
    for (const query of queries) {
      main.query.set(query);
      const result = await worker.query.execute(query);
      expect(result.location).toBe('worker');
      expect(visibleIds(worker)).toEqual(visibleIds(main));
    }
    expect(worker.getMetrics().worker.requests).toBe(3);
  });

  it('splits a query: serializable parts in the worker, custom predicates and sorts on main', async () => {
    const data = makePeople(3000, 5);
    const columns = [
      { id: 'team' },
      { id: 'age' },
      { id: 'score' },
      { id: 'name', sortingFn: byLength },
    ];
    const main = createGridEngine<Person>({ data, columns, execution: { mode: 'sync' } });
    const worker = createGridEngine<Person>({
      data,
      columns,
      execution: { worker: createInlineWorker, workerThreshold: 1000 },
    });
    const even = { key: 'even', predicate: (person: Person) => person.id % 2 === 0, dependsOn: [] };
    const cases = [
      // Custom predicate on main, filter and sort in the worker.
      {
        query: {
          filters: [{ columnId: 'team', operator: 'equals' as const, value: 'red' }],
          customFilters: [even],
          sorting: [{ columnId: 'age', desc: true }],
        },
        location: 'worker',
        requests: 1,
      },
      // Function comparator: the worker filters, the main thread sorts.
      {
        query: {
          filters: [{ columnId: 'age', operator: 'gte' as const, value: 40 }],
          sorting: [{ columnId: 'name' }],
        },
        location: 'worker',
        requests: 1,
      },
      // Nothing serializable: main thread only.
      {
        query: { customFilters: [even], sorting: [{ columnId: 'name' }] },
        location: 'main',
        requests: 0,
      },
    ];
    for (const { query, location, requests } of cases) {
      const before = worker.getMetrics().worker.requests;
      main.query.set(query);
      const result = await worker.query.execute(query);
      expect(result.location).toBe(location);
      expect(worker.getMetrics().worker.requests - before).toBe(requests);
      expect(visibleIds(worker)).toEqual(visibleIds(main));
    }
  });

  it('places nil values low / high / first / last in the worker, the index and a plain sort', async () => {
    const data = makePeople(3000, 9);
    const variants = ['high', 'low', 'first', 'last'] as const;
    for (const sortUndefined of variants) {
      const plain = createGridEngine<Person>({
        data,
        columns: [{ id: 'score', sortUndefined }],
        execution: { mode: 'sync' },
      });
      const indexed = createGridEngine<Person>({
        data,
        columns: [{ id: 'score', sortUndefined, index: 'sorted' }],
        execution: { mode: 'sync' },
      });
      const worker = createGridEngine<Person>({
        data,
        columns: [{ id: 'score', sortUndefined }],
        execution: { worker: createInlineWorker, workerThreshold: 1000 },
      });
      for (const desc of [false, true]) {
        const query = { sorting: [{ columnId: 'score', desc }] };
        plain.query.set(query);
        indexed.query.set(query);
        await worker.query.execute(query);
        const ids = visibleIds(plain);
        const firstIsNil = plain.data.get(ids[0] ?? -1)?.score === null;
        const nilFirst =
          sortUndefined === 'first' ||
          (sortUndefined === 'high' && desc) ||
          (sortUndefined === 'low' && !desc);
        expect(firstIsNil).toBe(nilFirst);
        expect(visibleIds(indexed)).toEqual(ids);
        expect(visibleIds(worker)).toEqual(ids);
      }
    }
  });

  it('applies changes committed while the worker was running', async () => {
    const data = makePeople(2000, 4);
    const engine = createGridEngine<Person>({
      data,
      execution: { worker: createInlineWorker, workerThreshold: 100 },
    });
    const reference = createGridEngine<Person>({ data, execution: { mode: 'sync' } });
    const query = {
      filters: [{ columnId: 'team', operator: 'equals' as const, value: 'red' }],
      sorting: [{ columnId: 'age' }],
    };
    const pending = engine.query.execute(query);
    engine.data.update(1, { team: 'red', age: 1 });
    engine.data.delete(2);
    engine.data.insert({ id: 9999, name: 'new', age: 0, team: 'red', score: 1 });
    await pending;
    reference.data.update(1, { team: 'red', age: 1 });
    reference.data.delete(2);
    reference.data.insert({ id: 9999, name: 'new', age: 0, team: 'red', score: 1 });
    reference.query.set(query);
    expect(visibleIds(engine)).toEqual(visibleIds(reference));

    // Later mutations keep the worker replica in sync.
    engine.data.update(3, { team: 'red' });
    reference.data.update(3, { team: 'red' });
    engine.query.set({ sorting: [{ columnId: 'name' }] });
    await engine.query.execute(query);
    reference.query.set(query);
    expect(visibleIds(engine)).toEqual(visibleIds(reference));
  });

  it('time-slices large main-thread runs', async () => {
    const data = makePeople(20_000, 8);
    const engine = createGridEngine<Person>({ data, execution: { asyncThreshold: 10_000 } });
    const reference = createGridEngine<Person>({ data, execution: { mode: 'sync' } });
    const query = {
      filters: [{ columnId: 'name', value: 'e' }],
      sorting: [{ columnId: 'score', desc: true }],
    };
    const result = engine.query.execute(query);
    expect(engine.query.getState().status).toBe('running');
    await result;
    reference.query.set(query);
    expect(visibleIds(engine)).toEqual(visibleIds(reference));
    expect(engine.query.getState().status).toBe('idle');
  });

  it('cancels a superseded async query', async () => {
    const engine = createGridEngine<Person>({
      data: makePeople(20_000),
      execution: { asyncThreshold: 10_000 },
    });
    const first = engine.query.execute({ sorting: [{ columnId: 'age' }] });
    const second = engine.query.execute({ sorting: [{ columnId: 'score' }] });
    await expect(first).rejects.toBeDefined();
    await second;
    expect(engine.query.get().sorting?.[0]?.columnId).toBe('score');
  });

  it('runs custom stages with a runtime extension, re-sending the context on key changes', async () => {
    const data = makePeople(2000, 13);
    const contexts: unknown[] = [];
    const extension: WorkerExtension = {
      setContext: (context) => contexts.push(context),
      filter: (spec, rows) => {
        const min = Number(Reflect.get(Object(spec), 'min'));
        const limit = Number(contexts.at(-1) ?? 0);
        return (slot) => Number(rows.record(slot).age) >= Math.max(min, limit);
      },
      sort: () => ({ key: (slot) => slot % 7, compare: (a, b) => Number(a) - Number(b) }),
    };
    const worker = createGridEngine<Person>({
      data,
      execution: { worker: () => createInlineWorker({ extension }), workerThreshold: 100 },
    });
    const main = createGridEngine<Person>({ data, execution: { mode: 'sync' } });
    for (const limit of [0, 50, 50]) {
      const result = await worker.query.execute(contextQuery(limit));
      main.query.set(contextQuery(limit));
      expect(result.location).toBe('worker');
      expect(visibleIds(worker)).toEqual(visibleIds(main));
    }
    // Sent once per new key.
    expect(contexts).toEqual([0, 50]);
  });

  it('falls back to the main thread when the worker cannot run a custom stage', async () => {
    const data = makePeople(500, 2);
    const engine = createGridEngine<Person>({
      data,
      execution: { worker: createInlineWorker, workerThreshold: 10 },
    });
    const errors: unknown[] = [];
    engine.on('error', (error) => errors.push(error));
    const result = await engine.query.execute({
      customFilters: [
        {
          key: 'young',
          predicate: (person) => person.age < 30,
          worker: { spec: { name: 'young' }, fields: ['age'] },
        },
      ],
    });
    expect(result.location).toBe('main');
    expect(errors).toHaveLength(1);
    expect(visibleIds(engine).every((id) => (engine.data.get(id)?.age ?? 99) < 30)).toBe(true);
  });

  it('delivers events caused inside deferEvents after a microtask', async () => {
    const engine = createGridEngine<Person>({ data: makePeople(50), execution: { mode: 'sync' } });
    const seen: string[] = [];
    engine.subscribe(() => seen.push('change'));
    engine.deferEvents(() => {
      engine.query.set({ sorting: [{ columnId: 'age' }] });
      engine.data.update(1, { name: 'x' });
    });
    expect(seen).toEqual([]);
    await Promise.resolve();
    expect(seen).toEqual(['change']);
  });

  it('sorts with named comparators in the worker, the index and on the main thread', async () => {
    const data = makePeople(3000, 17);
    // Teams in a fixed business order.
    const order = ['gold', 'blue', 'red', 'green'];
    const teamOrder: NamedComparator = {
      name: 'teamOrder',
      key: (value) => order.indexOf(String(value)),
      compare: (a, b) => Number(a) - Number(b),
    };
    // Gold always last, whatever the direction; the others by name in the rule's direction.
    const goldLast: NamedComparator = {
      name: 'goldLast',
      handlesDirection: true,
      compare: (a, b, { desc }) => {
        if (a === 'gold' || b === 'gold') return a === b ? 0 : a === 'gold' ? 1 : -1;
        const result = String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
        return desc ? -result : result;
      },
    };
    const comparators = [teamOrder, goldLast];
    for (const named of comparators) {
      const columns: EngineColumn<Person>[] = [{ id: 'team', sortingFn: named }];
      const main = createGridEngine<Person>({ data, columns, execution: { mode: 'sync' } });
      const indexed = createGridEngine<Person>({
        data,
        columns: [{ id: 'team', sortingFn: named, index: 'sorted' }],
        execution: { mode: 'sync' },
      });
      const worker = createGridEngine<Person>({
        data,
        columns,
        execution: { worker: () => createInlineWorker({ comparators }), workerThreshold: 100 },
      });
      for (const desc of [false, true]) {
        const query = { sorting: [{ columnId: 'team', desc }] };
        main.query.set(query);
        indexed.query.set(query);
        const result = await worker.query.execute(query);
        expect(result.location).toBe('worker');
        const teams = visibleIds(main).map((id) => main.data.get(id)?.team);
        const edges = [teams[0], teams.at(-1)];
        const expected =
          named === goldLast
            ? [desc ? 'red' : 'blue', 'gold']
            : [desc ? 'green' : 'gold', desc ? 'gold' : 'green'];
        expect(edges).toEqual(expected);
        expect(visibleIds(indexed)).toEqual(visibleIds(main));
        expect(visibleIds(worker)).toEqual(visibleIds(main));
      }
    }
  });

  it('gives nil values to the comparator with sortUndefined: false', () => {
    const data = makePeople(200, 3);
    const nullFirst: NamedComparator = {
      name: 'nullFirst',
      compare: (a, b) => (a === b ? 0 : a === null ? -1 : b === null ? 1 : Number(a) - Number(b)),
    };
    const engine = createGridEngine<Person>({
      data,
      columns: [{ id: 'score', sortingFn: nullFirst, sortUndefined: false }],
      execution: { mode: 'sync' },
    });
    engine.query.set({ sorting: [{ columnId: 'score' }] });
    const first = engine.data.get(visibleIds(engine)[0] ?? -1);
    expect(first?.score).toBeNull();
    engine.query.set({ sorting: [{ columnId: 'score', desc: true }] });
    const last = engine.data.get(visibleIds(engine).at(-1) ?? -1);
    expect(last?.score).toBeNull();
  });
});
