import { describe, expect, it, vi } from 'vitest';

import { createGridEngine } from '../src';
import { flush, visibleIds, waitFor } from './helpers';

interface Node {
  id: string;
  name: string;
  size: number;
  parentId?: string | null;
  hasChildren?: boolean;
  children?: Node[];
}

const tree: Node[] = [
  {
    id: 'a',
    name: 'alpha',
    size: 3,
    children: [
      { id: 'a1', name: 'apple', size: 1 },
      { id: 'a2', name: 'avocado', size: 2, children: [{ id: 'a2x', name: 'almond', size: 5 }] },
    ],
  },
  { id: 'b', name: 'beta', size: 1, children: [{ id: 'b1', name: 'banana', size: 9 }] },
  { id: 'c', name: 'gamma', size: 2 },
];

describe('tree expansion', () => {
  it('flattens eager nested children according to the expanded state', () => {
    const engine = createGridEngine<Node>({
      data: tree,
      tree: { getSubRows: (row) => row.children },
    });
    expect(visibleIds(engine)).toEqual(['a', 'b', 'c']);
    engine.query.set({ expanded: { a: true } });
    expect(visibleIds(engine)).toEqual(['a', 'a1', 'a2', 'b', 'c']);
    engine.query.set({ expanded: true });
    expect(visibleIds(engine)).toEqual(['a', 'a1', 'a2', 'a2x', 'b', 'b1', 'c']);
    expect(engine.access.rows.getById('a2x')?.depth).toBe(2);
    expect(engine.access.rows.getById('a')?.canExpand).toBe(true);
    expect(engine.access.rows.getById('c')?.canExpand).toBe(false);
  });

  it('supports parent references on flat data', () => {
    const flat: Node[] = [
      { id: 'x1', name: 'child', size: 1, parentId: 'x' },
      { id: 'x', name: 'parent', size: 2, parentId: null },
    ];
    const engine = createGridEngine<Node>({
      data: flat,
      tree: { getParentId: (row) => row.parentId },
    });
    engine.query.set({ expanded: true });
    expect(visibleIds(engine)).toEqual(['x', 'x1']);
  });

  it('sorts siblings and keeps ancestors of matches when filtering', () => {
    const engine = createGridEngine<Node>({
      data: tree,
      tree: { getSubRows: (row) => row.children },
    });
    engine.query.set({ expanded: true, sorting: [{ columnId: 'size', desc: true }] });
    expect(visibleIds(engine)).toEqual(['a', 'a2', 'a2x', 'a1', 'c', 'b', 'b1']);
    engine.query.set({ expanded: true, filters: [{ columnId: 'name', value: 'almond' }] });
    expect(visibleIds(engine)).toEqual(['a', 'a2', 'a2x']);
    engine.query.set({
      expanded: true,
      filters: [{ columnId: 'name', value: 'almond' }],
      treeFilterMode: 'matchedOnly',
    });
    expect(visibleIds(engine)).toEqual([]);
  });

  it('cascades deletes to children', () => {
    const engine = createGridEngine<Node>({
      data: tree,
      tree: { getSubRows: (row) => row.children },
    });
    engine.data.delete('a');
    expect(engine.data.has('a2x')).toBe(false);
    expect(engine.data.size).toBe(4 - 1);
  });

  it('loads children lazily, deduplicates and exposes loading state', async () => {
    const getChildren = vi.fn<(parentId: string | number) => Promise<Node[]>>(async (parentId) => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return [
        { id: `${parentId}-1`, name: 'one', size: 1 },
        { id: `${parentId}-2`, name: 'two', size: 2 },
      ];
    });
    const engine = createGridEngine<Node>({
      data: [{ id: 'p', name: 'parent', size: 1, hasChildren: true }],
      tree: {
        childDataSource: { getChildren },
        getRowCanExpand: (row) => row.hasChildren === true,
      },
    });
    expect(engine.expansion.canExpand('p')).toBe(true);
    engine.query.set({ expanded: { p: true } });
    engine.query.set({ expanded: { p: true }, sorting: [] });
    expect(engine.expansion.getChildrenState('p').status).toBe('loading');
    await waitFor(() => engine.expansion.getChildrenState('p').status === 'success');
    expect(getChildren).toHaveBeenCalledTimes(1);
    expect(visibleIds(engine)).toEqual(['p', 'p-1', 'p-2']);
    expect(engine.access.rows.getById('p-1')?.depth).toBe(1);

    // Diff replace of the root data keeps lazily loaded children.
    engine.data.replace([{ id: 'p', name: 'renamed', size: 1, hasChildren: true }]);
    expect(visibleIds(engine)).toEqual(['p', 'p-1', 'p-2']);
  });

  it('retries failed loads and recovers', async () => {
    let calls = 0;
    const engine = createGridEngine<Node>({
      data: [{ id: 'p', name: 'parent', size: 1, hasChildren: true }],
      onError: () => {},
      tree: {
        getRowCanExpand: () => true,
        childDataSource: {
          getChildren: async () => {
            calls++;
            if (calls === 1) throw new Error('boom');
            return [{ id: 'k', name: 'kid', size: 1 }];
          },
        },
      },
    });
    await engine.expansion.loadChildren('p');
    expect(engine.expansion.getChildrenState('p').status).toBe('error');
    await engine.expansion.retryChildren('p');
    expect(engine.expansion.getChildrenState('p').status).toBe('success');
    expect(engine.data.getChildren('p').map((row) => row.id)).toEqual(['k']);
  });

  it('ignores children that arrive after the parent was deleted', async () => {
    let resolve: ((rows: Node[]) => void) | undefined;
    const engine = createGridEngine<Node>({
      data: [{ id: 'p', name: 'parent', size: 1 }],
      tree: {
        getRowCanExpand: () => true,
        childDataSource: { getChildren: () => new Promise<Node[]>((settle) => (resolve = settle)) },
      },
    });
    const load = engine.expansion.loadChildren('p');
    await flush();
    engine.data.delete('p');
    resolve?.([{ id: 'late', name: 'late', size: 1 }]);
    await load;
    expect(engine.data.has('late')).toBe(false);
    expect(engine.expansion.getChildrenState('p').status).toBe('idle');
  });

  it('loads children eagerly', async () => {
    const engine = createGridEngine<Node>({
      data: [
        { id: 'p', name: 'p', size: 1 },
        { id: 'q', name: 'q', size: 1 },
      ],
      tree: {
        loading: 'eager',
        eagerDepth: 1,
        childDataSource: { getChildren: async (id) => [{ id: `${id}.c`, name: 'c', size: 1 }] },
      },
    });
    await waitFor(() => engine.data.size === 4);
    expect(engine.data.has('p.c.c')).toBe(false);
  });
});

describe('detail expansion', () => {
  it('emits detail rows for expanded rows and loads detail data lazily', async () => {
    const getDetail = vi.fn<(id: string | number) => Promise<{ text: string }>>(async (id) => ({
      text: `detail of ${id}`,
    }));
    const engine = createGridEngine<Node, { text: string }>({
      data: tree.map(({ children: _children, ...row }) => row),
      detail: { detailDataSource: { getDetail } },
    });
    engine.query.set({ expanded: { b: true }, includeDetailRows: true });
    expect(visibleIds(engine)).toEqual(['a', 'b', 'b::detail', 'c']);
    const detailRow = engine.access.rows.getByIndex(2);
    expect(detailRow?.kind).toBe('detail');
    expect(detailRow?.parentId).toBe('b');
    await waitFor(() => engine.expansion.getDetailState('b').status === 'success');
    expect(engine.expansion.getDetailState('b').data).toEqual({ text: 'detail of b' });
    await engine.expansion.loadDetail('b');
    expect(getDetail).toHaveBeenCalledTimes(1);
  });

  it('derives detail synchronously with a stable state object', () => {
    const engine = createGridEngine<Node, string>({
      data: [{ id: 'a', name: 'alpha', size: 1 }],
      detail: { getDetail: (row) => row.name.toUpperCase() },
    });
    const state = engine.expansion.getDetailState('a');
    expect(state.data).toBe('ALPHA');
    expect(engine.expansion.getDetailState('a')).toBe(state);
    engine.data.update('a', { name: 'beta' });
    expect(engine.expansion.getDetailState('a').data).toBe('BETA');
  });
});
