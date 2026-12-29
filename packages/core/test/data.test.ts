import { describe, expect, it, vi } from 'vitest';

import { createGridEngine, isGridEngineError } from '../src';
import { defined, makePeople, visibleIds } from './helpers';
import type { Person } from './helpers';

describe('data management', () => {
  it('keeps row identity independent from position', () => {
    const engine = createGridEngine<Person>({ data: makePeople(5) });
    engine.query.set({ sorting: [{ columnId: 'age', desc: true }] });
    const first = defined(engine.access.rows.getByIndex(0));
    expect(engine.access.rows.getById(first.id)?.data).toBe(first.data);
    expect(engine.access.rows.getIndexById(first.id)).toBe(0);
  });

  it('supports insert, update, delete and versions', () => {
    const engine = createGridEngine<Person>({ data: makePeople(3) });
    const before = engine.getVersion();
    engine.data.insert({ id: 10, name: 'zed', age: 30, team: 'red', score: 1 });
    expect(engine.data.size).toBe(4);
    expect(engine.getVersion().structure).toBe(before.structure + 1);

    engine.data.update(10, { age: 31 });
    expect(engine.data.get(10)?.age).toBe(31);
    expect(engine.data.getVersion(10)).toBe(2);
    expect(engine.getVersion().structure).toBe(before.structure + 1);

    engine.data.delete(10);
    expect(engine.data.has(10)).toBe(false);
    expect(visibleIds(engine)).toEqual([0, 1, 2]);
  });

  it('skips no-op updates', () => {
    const engine = createGridEngine<Person>({ data: makePeople(2) });
    const version = engine.getVersion().data;
    engine.data.update(0, { age: defined(engine.data.get(0)).age });
    expect(engine.getVersion().data).toBe(version);
  });

  it('commits a batch once and notifies once', () => {
    const engine = createGridEngine<Person>({ data: makePeople(5) });
    const listener = vi.fn<() => void>();
    engine.subscribe(listener);
    engine.data.batch(() => {
      engine.data.update(0, { age: 99 });
      engine.data.update(1, { age: 98 });
      engine.data.delete(2);
    });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(engine.getMetrics().mutations.commits).toBe(2);
  });

  it('rolls back a failing batch', () => {
    const engine = createGridEngine<Person>({ data: makePeople(4) });
    const snapshot = visibleIds(engine);
    const age = engine.data.get(0)?.age;
    expect(() =>
      engine.data.batch(() => {
        engine.data.update(0, { age: 1 });
        engine.data.delete(1);
        engine.data.insert({ id: 50, name: 'x', age: 1, team: 'red', score: 1 });
        engine.data.update(999, { age: 1 });
      }),
    ).toThrow('No row');
    expect(engine.data.get(0)?.age).toBe(age);
    expect(engine.data.has(1)).toBe(true);
    expect(engine.data.has(50)).toBe(false);
    expect(visibleIds(engine)).toEqual(snapshot);
  });

  it('rejects duplicate ids and stale versions', () => {
    const engine = createGridEngine<Person>({ data: makePeople(2) });
    expect(() => engine.data.insert({ id: 0, name: 'dup', age: 1, team: 'red', score: 1 })).toThrow(
      expect.toSatisfy((error) => isGridEngineError(error, 'DUPLICATE_ID')),
    );
    engine.data.update(0, { age: 5 });
    expect(() => engine.data.update(0, { age: 6 }, { expectedVersion: 1 })).toThrow('expected 1');
  });

  it('replaces with a keyed diff and keeps unchanged identity', () => {
    const people = makePeople(4);
    const engine = createGridEngine<Person>({ data: people });
    const kept = engine.access.rows.getById(1);
    const next: Person[] = [
      defined(people[3]),
      defined(people[1]),
      { ...defined(people[0]), age: 77 },
    ];
    engine.data.replace(next);
    expect(visibleIds(engine)).toEqual([3, 1, 0]);
    expect(engine.data.get(1)).toBe(kept?.data);
    expect(engine.data.get(0)?.age).toBe(77);
    expect(engine.data.has(2)).toBe(false);
  });

  it('exposes stable root data for compatibility integrations', () => {
    const engine = createGridEngine<Person>({ data: makePeople(3) });
    const a = engine.data.getRootData();
    expect(engine.data.getRootData()).toBe(a);
    engine.data.update(0, { age: 3 });
    expect(engine.data.getRootData()).not.toBe(a);
  });

  it('enforces the row limit', () => {
    const engine = createGridEngine<Person>({ data: makePeople(3), memory: { maxRows: 4 } });
    expect(() =>
      engine.data.insert(makePeople(2, 9).map((person, i) => ({ ...person, id: 100 + i }))),
    ).toThrow('maxRows');
  });

  it('throws after destroy', () => {
    const engine = createGridEngine<Person>({ data: makePeople(1) });
    engine.destroy();
    expect(engine.isDestroyed).toBe(true);
    const person = defined(makePeople(1)[0]);
    expect(() => engine.data.insert(person)).toThrow('destroyed');
  });

  it('deletes a parent with hundreds of thousands of children', () => {
    const children = Array.from({ length: 200_000 }, (_, i) => ({ id: i + 1, parentId: 0 }));
    const engine = createGridEngine<{ id: number; parentId: number | null }>({
      data: [{ id: 0, parentId: null }, ...children],
      tree: { getParentId: (row) => row.parentId },
    });
    expect(engine.data.size).toBe(200_001);
    engine.data.delete(0);
    expect(engine.data.size).toBe(0);
  });
});
