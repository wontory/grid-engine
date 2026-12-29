import { describe, expect, it } from 'vitest';

import { createGridEngine } from '../src';
import type { EngineQuery } from '../src';
import { createRandom, defined, makePeople, makePerson, personField, visibleIds } from './helpers';
import type { Person } from './helpers';

function numberValue(value: unknown): number {
  if (typeof value !== 'number') throw new Error(`Expected a number, got ${String(value)}.`);
  return value;
}

/** Naive reference implementation used to check the engine. */
function reference(people: readonly Person[], query: EngineQuery<Person>): number[] {
  let rows = people.slice();
  for (const filter of query.filters ?? []) {
    rows = rows.filter((person) => {
      const value = personField(person, filter.columnId);
      switch (filter.operator) {
        case 'equals':
          return value === filter.value;
        case 'gte':
          return typeof value === 'number' && value >= numberValue(filter.value);
        case 'contains':
          return String(value).toLowerCase().includes(String(filter.value).toLowerCase());
        case 'in':
          return Array.isArray(filter.value) && filter.value.includes(value);
        default:
          throw new Error('The reference does not support this operator.');
      }
    });
  }
  const sorting = query.sorting ?? [];
  if (sorting.length > 0) {
    const position = new Map(people.map((person, i) => [person.id, i]));
    rows.sort((a, b) => {
      for (const rule of sorting) {
        const x = personField(a, rule.columnId);
        const y = personField(b, rule.columnId);
        if (x === y) continue;
        if (x === null) return 1;
        if (y === null) return -1;
        const result = x > y ? 1 : -1;
        return rule.desc ? -result : result;
      }
      return defined(position.get(a.id)) - defined(position.get(b.id));
    });
  }
  return rows.map((row) => row.id);
}

function patchOf(key: 'age' | 'team' | 'score' | 'name', fresh: Person): Partial<Person> {
  switch (key) {
    case 'age':
      return { age: fresh.age };
    case 'team':
      return { team: fresh.team };
    case 'score':
      return { score: fresh.score };
    case 'name':
      return { name: fresh.name };
  }
}

describe('query processing', () => {
  const people = makePeople(500);

  it('filters with operators', () => {
    const engine = createGridEngine<Person>({ data: people });
    const query: EngineQuery<Person> = {
      filters: [
        { columnId: 'team', operator: 'equals', value: 'red' },
        { columnId: 'age', operator: 'gte', value: 40 },
      ],
    };
    engine.query.set(query);
    expect(visibleIds(engine)).toEqual(reference(people, query));
    expect(engine.access.rows.getRootCount()).toBe(reference(people, query).length);
  });

  it('infers operators and applies the global filter', () => {
    const engine = createGridEngine<Person>({ data: people });
    engine.query.set({ filters: [{ columnId: 'name', value: 'ADA' }] });
    expect(visibleIds(engine)).toEqual(
      reference(people, { filters: [{ columnId: 'name', operator: 'contains', value: 'ada' }] }),
    );
    engine.query.set({ filters: [{ columnId: 'age', value: [20, 22] }] });
    expect(
      visibleIds(engine).every((id) => {
        const age = typeof id === 'number' ? people[id]?.age : undefined;
        return age !== undefined && age >= 20 && age <= 22;
      }),
    ).toBe(true);
    engine.query.set({ globalFilter: 'gold' });
    expect(visibleIds(engine)).toEqual(
      people.filter((person) => person.team === 'gold').map((person) => person.id),
    );
  });

  it('sorts with multiple rules, nil last and stable ties', () => {
    const engine = createGridEngine<Person>({ data: people });
    const query: EngineQuery<Person> = {
      sorting: [{ columnId: 'team' }, { columnId: 'score', desc: true }],
    };
    engine.query.set(query);
    expect(visibleIds(engine)).toEqual(reference(people, query));
  });

  it('paginates the flattened result', () => {
    const engine = createGridEngine<Person>({ data: people });
    engine.query.set({
      sorting: [{ columnId: 'age' }],
      pagination: { pageIndex: 2, pageSize: 25 },
    });
    const all = reference(people, { sorting: [{ columnId: 'age' }] });
    expect(visibleIds(engine)).toEqual(all.slice(50, 75));
    expect(engine.access.rows.getTotalCount()).toBe(500);
    expect(engine.access.rows.getIndexById(defined(all[50]))).toBe(0);
    expect(engine.access.rows.getIndexById(defined(all[0]))).toBe(-1);
  });

  it('groups, aggregates and expands groups', () => {
    const engine = createGridEngine<Person>({
      data: people,
      columns: [
        { id: 'team' },
        { id: 'age', aggregationFn: 'mean' },
        { id: 'score', aggregationFn: 'sum' },
        { id: 'name', aggregationFn: 'count' },
      ],
    });
    engine.query.set({ grouping: ['team'], sorting: [{ columnId: 'team' }] });
    const groups = engine.access.rows.getRange(0, engine.access.rows.getCount());
    expect(groups.map((row) => row.groupingValue)).toEqual(['blue', 'gold', 'green', 'red']);
    for (const group of groups) {
      const members = people.filter((person) => person.team === group.groupingValue);
      expect(group.kind).toBe('group');
      expect(group.leafCount).toBe(members.length);
      expect(group.getValue('name')).toBe(members.length);
      expect(group.getValue('score')).toBeCloseTo(
        members.reduce((sum, person) => sum + (person.score ?? 0), 0),
        6,
      );
      expect(group.getValue('age')).toBeCloseTo(
        members.reduce((sum, person) => sum + person.age, 0) / members.length,
        6,
      );
    }
    const first = defined(groups[0]);
    engine.query.set({
      grouping: ['team'],
      sorting: [{ columnId: 'team' }],
      expanded: { [String(first.id)]: true },
    });
    expect(engine.access.rows.getCount()).toBe(4 + first.leafCount);
    expect(engine.access.rows.getByIndex(1)?.depth).toBe(1);
  });

  it('sorts groups by aggregated values', () => {
    const engine = createGridEngine<Person>({
      data: people,
      columns: [{ id: 'team' }, { id: 'score', aggregationFn: 'sum' }],
    });
    engine.query.set({ grouping: ['team'], sorting: [{ columnId: 'score', desc: true }] });
    const sums = engine.access.rows.getRange(0, 4).map((row) => numberValue(row.getValue('score')));
    expect([...sums].sort((a, b) => b - a)).toEqual(sums);
  });

  it('supports nested grouping', () => {
    const engine = createGridEngine<Person>({
      data: people,
      columns: [{ id: 'team' }, { id: 'age' }],
    });
    engine.query.set({ grouping: ['team', 'age'], expanded: true });
    const nested = engine.access.rows
      .getRange(0, engine.access.rows.getCount())
      .filter((row) => row.kind === 'group' && row.depth === 1);
    expect(nested.length).toBeGreaterThan(4);
    expect(String(nested[0]?.id)).toMatch(/^team:\w+>age:\d+$/);
  });

  it('uses indexes chosen by the planner', () => {
    const engine = createGridEngine<Person>({
      data: makePeople(5000),
      columns: [
        { id: 'team', index: 'hash' },
        { id: 'age', index: ['hash', 'sorted', 'block'] },
        { id: 'name' },
      ],
    });
    // Selective filters use an index…
    expect(
      engine.query.explain({ filters: [{ columnId: 'age', operator: 'equals', value: 30 }] })
        .filter,
    ).toMatch(/^hash\(age\)/);
    expect(
      engine.query.explain({ filters: [{ columnId: 'age', operator: 'gte', value: 66 }] }).filter,
    ).toMatch(/^sorted-range\(age\)/);
    // …while a filter matching a quarter of the rows is cheaper as a scan.
    expect(
      engine.query.explain({ filters: [{ columnId: 'team', operator: 'equals', value: 'red' }] })
        .filter,
    ).toBe('scan');
    expect(engine.query.explain({ filters: [{ columnId: 'name', value: 'ada' }] }).filter).toBe(
      'scan',
    );

    const data = engine.data.getRootData();
    for (const query of [
      { filters: [{ columnId: 'age', operator: 'equals' as const, value: 30 }] },
      { filters: [{ columnId: 'age', operator: 'gte' as const, value: 60 }] },
      {
        filters: [{ columnId: 'team', operator: 'in' as const, value: ['red', 'blue'] }],
        sorting: [{ columnId: 'age', desc: true }],
      },
      {
        filters: [{ columnId: 'age', operator: 'in' as const, value: [20, 21] }],
        sorting: [{ columnId: 'age' }],
      },
    ]) {
      engine.query.set(query);
      expect(visibleIds(engine)).toEqual(reference(data, query));
    }
  });

  it('reuses cached stage results when unrelated columns change', () => {
    const engine = createGridEngine<Person>({ data: makePeople(1000) });
    const a: EngineQuery<Person> = {
      filters: [{ columnId: 'team', operator: 'equals', value: 'red' }],
      sorting: [{ columnId: 'age' }],
    };
    const b: EngineQuery<Person> = { sorting: [{ columnId: 'name' }] };
    engine.query.set(a);
    engine.query.set(b);
    engine.data.update(3, { score: 1 });
    const hits = engine.getMetrics().queries.cacheHits;
    engine.query.set(a);
    expect(engine.getMetrics().queries.cacheHits).toBe(hits + 2);
    // The active query is patched incrementally, so its cache entry stays valid…
    engine.data.update(4, { team: 'blue' });
    engine.query.set(b);
    engine.query.set(a);
    expect(engine.getMetrics().queries.lastStrategy).toBe('filter:cache sort:cache');
    // …but a cached result of an inactive query is invalidated by a change of a column it reads.
    engine.query.set(b);
    engine.data.update(5, { team: 'gold' });
    engine.query.set(a);
    expect(engine.getMetrics().queries.lastStrategy).toContain('filter:scan');
    const data = engine.data.getRootData();
    expect(visibleIds(engine)).toEqual(reference(data, a));
  });

  it('narrows a filter from the previous result', () => {
    const engine = createGridEngine<Person>({ data: makePeople(1000) });
    engine.query.set({ filters: [{ columnId: 'name', value: 'a' }] });
    engine.query.set({ filters: [{ columnId: 'name', value: 'ad' }] });
    expect(engine.getMetrics().queries.lastStrategy).toContain('filter:narrow');
    const data = engine.data.getRootData();
    expect(visibleIds(engine)).toEqual(
      reference(data, { filters: [{ columnId: 'name', operator: 'contains', value: 'ad' }] }),
    );
  });

  it('keeps the active query correct under random mutations (incremental vs reference)', () => {
    const random = createRandom(42);
    const data = makePeople(400, 7);
    const engine = createGridEngine<Person>({
      data,
      columns: [
        { id: 'team', index: 'hash' },
        { id: 'age', index: 'sorted' },
        { id: 'name', sortingFn: 'basic' },
        { id: 'score' },
      ],
    });
    const queries: EngineQuery<Person>[] = [
      {
        filters: [{ columnId: 'team', operator: 'equals', value: 'red' }],
        sorting: [{ columnId: 'age' }],
      },
      {
        filters: [{ columnId: 'age', operator: 'gte', value: 40 }],
        sorting: [{ columnId: 'score', desc: true }, { columnId: 'name' }],
      },
      { sorting: [{ columnId: 'name' }] },
      { filters: [{ columnId: 'name', operator: 'contains', value: 'e' }] },
    ];
    let nextId = 10_000;
    for (const query of queries) {
      engine.query.set(query);
      for (let step = 0; step < 150; step++) {
        const ids = engine.data.getRootData().map((row) => row.id);
        const roll = random();
        engine.data.batch(() => {
          if (roll < 0.3) {
            engine.data.insert(makePerson(nextId, random));
            nextId++;
          } else if (roll < 0.5 && ids.length > 10) {
            engine.data.delete(defined(ids[Math.floor(random() * ids.length)]));
          } else {
            const id = defined(ids[Math.floor(random() * ids.length)]);
            const key = defined(
              (['age', 'team', 'score', 'name'] as const)[Math.floor(random() * 4)],
            );
            engine.data.update(id, patchOf(key, makePerson(id, random)));
          }
        });
        expect(visibleIds(engine)).toEqual(reference(engine.data.getRootData(), query));
      }
    }
    expect(engine.getMetrics().queries.incremental).toBeGreaterThan(500);
  });

  it('maintains aggregates incrementally', () => {
    const random = createRandom(3);
    const engine = createGridEngine<Person>({
      data: makePeople(300, 11),
      columns: [
        { id: 'team' },
        { id: 'score', aggregationFn: 'sum' },
        { id: 'age', aggregationFn: 'max' },
      ],
    });
    engine.query.set({
      grouping: ['team'],
      filters: [{ columnId: 'age', operator: 'gte', value: 30 }],
    });
    for (let step = 0; step < 100; step++) {
      const ids = engine.data.getRootData().map((row) => row.id);
      const id = defined(ids[Math.floor(random() * ids.length)]);
      if (random() < 0.2) engine.data.delete(id);
      else
        engine.data.update(id, {
          score: Math.round(random() * 100),
          team: random() < 0.2 ? 'red' : defined(engine.data.get(id)).team,
          age: 18 + Math.floor(random() * 40),
        });
      const rows = engine.data.getRootData().filter((person) => person.age >= 30);
      for (const group of engine.access.rows.getRange(0, engine.access.rows.getCount())) {
        const members = rows.filter((person) => person.team === group.groupingValue);
        expect(group.leafCount).toBe(members.length);
        expect(group.getValue('score')).toBeCloseTo(
          members.reduce((sum, person) => sum + (person.score ?? 0), 0),
          6,
        );
        expect(group.getValue('age')).toBe(Math.max(...members.map((person) => person.age)));
      }
    }
  });

  it('keeps group objects of untouched groups when a value changes', () => {
    const engine = createGridEngine<Person>({
      data: makePeople(200, 2),
      columns: [{ id: 'team' }, { id: 'score', aggregationFn: 'sum' }],
    });
    engine.query.set({ grouping: ['team'] });
    const before = engine.access.rows.getRange(0, 4);
    const red = defined(before.find((row) => row.groupingValue === 'red'));
    const target = defined(engine.data.getRootData().find((person) => person.team === 'red'));
    engine.data.update(target.id, { score: (target.score ?? 0) + 1 });
    const after = engine.access.rows.getRange(0, 4);
    const redAfter = defined(after.find((row) => row.groupingValue === 'red'));
    expect(redAfter.getValue('score')).toBeCloseTo(numberValue(red.getValue('score')) + 1, 6);
    for (const row of after.filter((entry) => entry.groupingValue !== 'red')) {
      const previous = defined(before.find((entry) => entry.id === row.id));
      expect(row.aggregates).toBe(previous.aggregates);
    }
  });

  it('supports derived columns with dependency tracking', () => {
    const engine = createGridEngine<Person>({
      data: makePeople(50),
      columns: [
        {
          id: 'label',
          accessorFn: (person) => `${person.team}-${person.age}`,
          dependsOn: ['team', 'age'],
        },
      ],
    });
    engine.query.set({ sorting: [{ columnId: 'label' }] });
    engine.data.update(1, { team: 'aaa' });
    expect(engine.access.rows.getByIndex(0)?.id).toBe(1);
    expect(engine.access.cells.getValue(1, 'label')).toBe(`aaa-${engine.data.get(1)?.age}`);
  });

  it('supports custom filters', () => {
    const engine = createGridEngine<Person>({ data: people });
    engine.query.set({
      customFilters: [{ key: 'even', predicate: (person) => person.id % 2 === 0, dependsOn: [] }],
    });
    expect(visibleIds(engine).every((id) => typeof id === 'number' && id % 2 === 0)).toBe(true);
  });
});

describe('narrowing a previous result', () => {
  const people = makePeople(1000, 6);

  it('filters all rows again when the context of a custom filter changes', () => {
    let minAge = 50;
    const older = {
      key: 'older',
      predicate: (person: Person) => person.age >= minAge,
      dependsOn: ['age'],
    };
    const engine = createGridEngine<Person>({ data: people });
    const run = (age: number) => {
      minAge = age;
      engine.query.set({ customFilters: [older], context: { key: String(age), value: age } });
      return engine.access.rows.getCount();
    };
    expect(run(50)).toBe(people.filter((person) => person.age >= 50).length);
    expect(run(20)).toBe(people.filter((person) => person.age >= 20).length);
  });

  it('filters all rows again when the value of a column filterFn changes', () => {
    const engine = createGridEngine<{ id: number; code: string }>({
      data: Array.from({ length: 99 }, (_, id) => ({ id, code: ['a', 'ab', 'b'][id % 3] ?? '' })),
      columns: [{ id: 'code', filterFn: (value, filterValue) => value === filterValue }],
    });
    engine.query.set({ filters: [{ columnId: 'code', value: 'a' }] });
    expect(engine.access.rows.getCount()).toBe(33);
    engine.query.set({ filters: [{ columnId: 'code', value: 'ab' }] });
    expect(engine.access.rows.getCount()).toBe(33);
  });

  it('still narrows a longer text search', () => {
    const engine = createGridEngine<Person>({ data: people });
    engine.query.set({ filters: [{ columnId: 'name', value: 'a' }] });
    engine.query.set({ filters: [{ columnId: 'name', value: 'ad' }] });
    expect(engine.getMetrics().queries.lastStrategy).toContain('filter:narrow');
    expect(engine.access.rows.getCount()).toBe(
      people.filter((person) => person.name.includes('ad')).length,
    );
  });
});
