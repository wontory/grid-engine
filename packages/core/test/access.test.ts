import { describe, expect, it, vi } from 'vitest';

import { createGridEngine } from '../src';
import { defined, makePeople } from './helpers';
import type { Person } from './helpers';

describe('access layer', () => {
  it('materializes row views lazily and keeps their identity', () => {
    const engine = createGridEngine<Person>({ data: makePeople(10) });
    const row = engine.access.rows.getByIndex(3);
    expect(engine.access.rows.getByIndex(3)).toBe(row);
    expect(row?.getValue('age')).toBe(engine.data.get(3)?.age);
    engine.data.update(3, { age: 1 });
    expect(engine.access.rows.getByIndex(3)).not.toBe(row);
    expect(row?.data?.age).not.toBe(1);
  });

  it('computes column layout, pinning and offsets', () => {
    const engine = createGridEngine<Person>({
      columns: [
        { id: 'id', size: 50 },
        { id: 'name', size: 200 },
        { id: 'age', size: 80 },
        { id: 'team', size: 120 },
        { id: 'score' },
      ],
    });
    const columns = engine.access.columns;
    expect(columns.getCount()).toBe(5);
    expect(columns.getTotalSize()).toBe(50 + 200 + 80 + 120 + 150);
    columns.setLayout({
      order: ['score', 'team'],
      visibility: { age: false },
      pinning: { left: ['id'], right: ['score'] },
      sizing: { name: 220 },
    });
    expect(columns.getRegion('left').columns.map((column) => column.id)).toEqual(['id']);
    expect(columns.getRegion('center').columns.map((column) => column.id)).toEqual([
      'team',
      'name',
    ]);
    expect(columns.getRegion('right').columns.map((column) => column.id)).toEqual(['score']);
    expect(columns.getById('name')?.start).toBe(120);
    expect(columns.getById('name')?.size).toBe(220);
    expect(columns.findIndexAtOffset(130)).toBe(1);
    expect(columns.getIndexById('age')).toBe(-1);
  });

  it('reads cells by id and by position', () => {
    const engine = createGridEngine<Person>({
      data: makePeople(5),
      columns: [{ id: 'name' }, { id: 'age' }],
    });
    expect(engine.access.cells.getValue(2, 'age')).toBe(engine.data.get(2)?.age);
    expect(engine.access.cells.getValueAt(2, 1)).toBe(engine.data.get(2)?.age);
  });

  it('notifies row and cell subscribers precisely', () => {
    const engine = createGridEngine<Person>({
      data: makePeople(5),
      columns: [
        { id: 'age' },
        { id: 'adult', accessorFn: (person) => person.age >= 18, dependsOn: ['age'] },
      ],
    });
    const row = vi.fn<() => void>();
    const age = vi.fn<() => void>();
    const adult = vi.fn<() => void>();
    const other = vi.fn<() => void>();
    engine.access.rows.subscribe(1, row);
    engine.access.cells.subscribe(1, 'age', age);
    engine.access.cells.subscribe(1, 'adult', adult);
    engine.access.rows.subscribe(2, other);
    engine.data.update(1, { age: 40 });
    expect(row).toHaveBeenCalledTimes(1);
    expect(age).toHaveBeenCalledTimes(1);
    expect(adult).not.toHaveBeenCalled();
    expect(other).not.toHaveBeenCalled();
    engine.data.update(1, { age: 5 });
    expect(adult).toHaveBeenCalledTimes(1);
    engine.data.update(1, { name: 'renamed' });
    expect(age).toHaveBeenCalledTimes(2);
  });

  it('keeps later cell subscribers when an earlier one unsubscribes twice', () => {
    const engine = createGridEngine<Person>({ data: makePeople(2), columns: [{ id: 'age' }] });
    const listener = vi.fn<() => void>();
    // Another column keeps the row's subscriptions alive in between.
    engine.access.cells.subscribe(1, 'name', () => undefined);
    const unsubscribe = engine.access.cells.subscribe(1, 'age', () => undefined);
    unsubscribe();
    engine.access.cells.subscribe(1, 'age', listener);
    unsubscribe();
    engine.data.update(1, { age: 1 });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('keeps a snapshot consistent while data changes', () => {
    const engine = createGridEngine<Person>({ data: makePeople(5) });
    engine.query.set({ sorting: [{ columnId: 'age' }] });
    const snapshot = engine.getSnapshot();
    const firstId = defined(snapshot.getIdAt(0));
    const firstAge = snapshot.getValue(0, 'age');
    engine.data.update(firstId, { age: 999 });
    engine.data.delete(defined(snapshot.getIdAt(1)));
    expect(snapshot.getIdAt(0)).toBe(firstId);
    expect(snapshot.getValue(0, 'age')).toBe(firstAge);
    expect(snapshot.rowCount).toBe(5);
    expect(engine.getSnapshot()).not.toBe(snapshot);
    expect(engine.getSnapshot()).toBe(engine.getSnapshot());
  });

  it('exposes metrics', () => {
    const engine = createGridEngine<Person>({
      data: makePeople(1000),
      columns: [{ id: 'age', index: 'hash' }],
    });
    engine.query.set({ filters: [{ columnId: 'age', operator: 'equals', value: 30 }] });
    const metrics = engine.getMetrics();
    expect(metrics.memory.rows).toBe(1000);
    expect(metrics.memory.indexedColumns).toBe(1);
    expect(metrics.queries.lastStrategy).toMatch(/hash\(age\)/);
  });

  it('changes the order version only when the row order changes', () => {
    const engine = createGridEngine<Person>({
      data: makePeople(50, 9),
      execution: { mode: 'sync' },
    });
    const rows = engine.access.rows;
    const start = rows.getOrderVersion();
    engine.data.update(0, { name: 'renamed' });
    expect(rows.getOrderVersion()).toBe(start);
    engine.query.set({ sorting: [{ columnId: 'age' }] });
    const sorted = rows.getOrderVersion();
    expect(sorted).not.toBe(start);
    engine.data.update(defined(rows.getIdAt(0)), { name: 'again' });
    expect(rows.getOrderVersion()).toBe(sorted);
    engine.data.update(defined(rows.getIdAt(0)), { age: 999 });
    expect(rows.getOrderVersion()).not.toBe(sorted);
  });
});
