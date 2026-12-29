// @vitest-environment jsdom
import { createGridEngine } from '@grid-engine/core';
import { Virtualizer } from '@tanstack/virtual-core';
import type { VirtualizerOptions } from '@tanstack/virtual-core';
import { describe, expect, it } from 'vitest';

import {
  bindVirtualizer,
  columnVirtualizerOptions,
  getGridWindow,
  rangeExtractorWith,
  rowVirtualizerOptions,
} from '../src';

type Row = Record<string, number> & { id: number };

const COLUMN_COUNT = 200;
const columns = Array.from({ length: COLUMN_COUNT }, (_, i) => ({ id: `c${i}`, size: 100 }));
const data: Row[] = Array.from({ length: 10_000 }, (_, index) => {
  const row: Row = { id: index };
  for (let column = 0; column < COLUMN_COUNT; column++) row[`c${column}`] = index * 1000 + column;
  return row;
});

/** Virtualizer with a fixed viewport: sizes and scroll offsets come from the test, not from layout. */
function headless(
  options: Partial<VirtualizerOptions<Element, Element>>,
  viewport = { width: 800, height: 360 },
) {
  let offset = 0;
  let notify: ((offset: number, isScrolling: boolean) => void) | undefined;
  const scrollElement = document.createElement('div');
  const virtualizer = new Virtualizer<Element, Element>({
    count: 0,
    estimateSize: () => 36,
    getScrollElement: () => scrollElement,
    observeElementRect: (_instance, callback) => callback(viewport),
    observeElementOffset: (_instance, callback) => {
      notify = callback;
      callback(offset, false);
    },
    scrollToFn: () => {},
    overscan: 0,
    ...options,
  });
  // Headless use: there is no public mount API outside of a framework adapter.
  // oxlint-disable-next-line no-underscore-dangle -- the headless mount API
  virtualizer._didMount();
  // oxlint-disable-next-line no-underscore-dangle -- the headless mount API
  virtualizer._willUpdate();
  return {
    virtualizer,
    scrollTo(next: number) {
      offset = next;
      notify?.(next, false);
    },
  };
}

describe('TanStack Virtual adapter', () => {
  it('drives row virtualization from the engine result', () => {
    const engine = createGridEngine<Row>({ data, columns });
    const { virtualizer, scrollTo } = headless(rowVirtualizerOptions(engine, { estimateSize: 36 }));
    expect(virtualizer.getTotalSize()).toBe(10_000 * 36);
    expect(virtualizer.getVirtualItems().map((item) => item.key)).toEqual([...Array(10).keys()]);
    scrollTo(36 * 500);
    expect(virtualizer.getVirtualItems()[0]?.key).toBe(500);
  });

  it('keeps the virtualizer in step with data and expansion changes', () => {
    const engine = createGridEngine<Row>({ data: data.slice(0, 100), columns });
    const { virtualizer } = headless({});
    const unbind = bindVirtualizer(engine, virtualizer, { type: 'rows' });
    expect(virtualizer.options.count).toBe(100);
    engine.query.set({ filters: [{ columnId: 'id', operator: 'lt', value: 10 }] });
    expect(virtualizer.options.count).toBe(10);
    unbind();
    engine.query.set({});
    expect(virtualizer.options.count).toBe(10);
  });

  it("keeps the consumer's onChange when bound to rows", () => {
    const engine = createGridEngine<Row>({ data: data.slice(0, 1000), columns });
    let changes = 0;
    const { virtualizer, scrollTo } = headless({ onChange: () => changes++ });
    const unbind = bindVirtualizer(engine, virtualizer, { type: 'rows' });
    changes = 0;
    scrollTo(36 * 100);
    expect(changes).toBe(1);
    // Engine changes re-apply the options; the handler still runs once per change.
    engine.data.update(1, { c0: -1 });
    engine.data.update(2, { c0: -1 });
    changes = 0;
    scrollTo(36 * 200);
    expect(changes).toBe(1);
    unbind();
    changes = 0;
    scrollTo(36 * 300);
    expect(changes).toBe(1);
  });

  it('uses row ids as keys so measurements follow rows across sorting', () => {
    const engine = createGridEngine<Row>({ data: data.slice(0, 50), columns });
    engine.query.set({ sorting: [{ columnId: 'id', desc: true }] });
    const options = rowVirtualizerOptions(engine);
    expect(options.getItemKey?.(0)).toBe(49);
  });

  it('virtualizes center columns with pinned widths as padding', () => {
    const engine = createGridEngine<Row>({ data, columns });
    engine.access.columns.setLayout({
      pinning: { left: ['c0', 'c1'], right: ['c199'] },
      sizing: { c5: 250 },
    });
    const options = columnVirtualizerOptions(engine);
    expect(options.count).toBe(COLUMN_COUNT - 3);
    expect(options.paddingStart).toBe(200);
    expect(options.paddingEnd).toBe(100);
    const { virtualizer } = headless(options);
    const items = virtualizer.getVirtualItems();
    expect(items[0]?.start).toBe(200);
    expect(items.find((item) => item.key === 'c5')?.size).toBe(250);
    expect(virtualizer.getTotalSize()).toBe(200 + 100 + (COLUMN_COUNT - 4) * 100 + 250);
  });

  it('re-measures columns when sizes change', () => {
    const engine = createGridEngine<Row>({ data, columns });
    const { virtualizer } = headless({});
    bindVirtualizer(engine, virtualizer, { type: 'columns' });
    const before = virtualizer.getTotalSize();
    engine.access.columns.setLayout({ sizing: { c3: 400 } });
    expect(virtualizer.getTotalSize()).toBe(before + 300);
  });

  it('produces a two-dimensional window touching only visible cells', () => {
    const engine = createGridEngine<Row>({ data, columns });
    engine.access.columns.setLayout({ pinning: { left: ['c0'] } });
    const rows = headless(rowVirtualizerOptions(engine), { width: 800, height: 360 });
    const columnAxis = headless(columnVirtualizerOptions(engine), { width: 800, height: 360 });
    rows.scrollTo(36 * 1000);
    columnAxis.scrollTo(100 * 50);
    const window = getGridWindow(engine, rows.virtualizer, columnAxis.virtualizer);
    expect(window.rows).toHaveLength(10);
    expect(window.left.map((column) => column.id)).toEqual(['c0']);
    expect(window.columns.length).toBeLessThan(12);
    const firstRow = window.rows[0]?.row;
    const firstCenter = window.center[0]?.column;
    if (!firstRow || !firstCenter) throw new Error('The window has no visible cells.');
    expect(firstRow.id).toBe(1000);
    expect(window.getValue(firstRow, firstCenter)).toBe(
      1000 * 1000 + Number(firstCenter.id.slice(1)),
    );
    expect(window.totalWidth).toBe(COLUMN_COUNT * 100);
  });

  it('loads remote rows for the visible range', async () => {
    const requested: number[] = [];
    const engine = createGridEngine<Row>({
      remote: {
        mode: 'range',
        blockSize: 50,
        dataSource: {
          fetch: async (query) => {
            const page = query.pagination?.pageIndex ?? 0;
            requested.push(page);
            return { rows: data.slice(page * 50, page * 50 + 50), totalCount: data.length };
          },
        },
      },
    });
    await engine.execution.whenIdle();
    const { virtualizer, scrollTo } = headless({});
    bindVirtualizer(engine, virtualizer, { type: 'rows', input: { prefetch: 0 } });
    scrollTo(36 * 2000);
    await engine.execution.whenIdle();
    expect(requested).toContain(40);
    expect(engine.access.rows.getByIndex(2000)?.kind).toBe('data');
  });

  it('keeps extra indexes rendered with a custom range extractor', () => {
    const extract = rangeExtractorWith(() => [0]);
    expect(extract({ startIndex: 10, endIndex: 12, overscan: 0, count: 100 })).toEqual([
      0, 10, 11, 12,
    ]);
  });
});
