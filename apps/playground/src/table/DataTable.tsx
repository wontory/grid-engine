import {
  engineCustomFilters,
  engineFunctions,
} from '@grid-engine/adapter-tanstack-table/functions';
import { useEngineTable } from '@grid-engine/adapter-tanstack-table/react';
import { useEngineGrid } from '@grid-engine/adapter-tanstack-virtual/react';
import type { RowId } from '@grid-engine/core';
import { createGridEngine } from '@grid-engine/core';
import { useGridEngine } from '@grid-engine/react';
import type { ExpandedState } from '@tanstack/react-table';
import { elementScroll, observeElementOffset } from '@tanstack/react-virtual';
import type { ReactNode } from 'react';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { css, cx } from '../../styled-system/css/index.js';
import type { Config } from '../App';
import type { Trade } from '../data/trades';
import { getTrades } from '../data/trades';
import { Checkbox } from '../ui/checkbox';
import { BodyRow } from './body-row';
import { ColumnMenu } from './column-menu';
import { columns, initialPinning } from './columns';
import type { Features } from './features';
import { features } from './features';
import { FilterCell } from './filter-cell';
import type { TradeContext } from './functions';
import type { Drag, Region } from './header-cell';
import { HeaderCell, reorderTo, startPointerTracking } from './header-cell';
import { useLiveUpdates, useSize } from './hooks';
import { Inspector } from './inspector';
import type { LaneLayout } from './lanes';
import { Lanes } from './lanes';
import type { Rules } from './rules';
import { NO_RULES, applyColumnRules, largeOrLoss } from './rules';
import { StatusBar } from './status-bar';
import { shared } from './styles';
import { Toolbar } from './toolbar';
import type { Placed, Selection, Table } from './types';
import {
  FILTER_HEIGHT,
  GROUP_HEIGHT,
  GUTTER,
  HEADER_HEIGHT,
  NO_SELECTION,
  ROW_HEIGHT,
  TOP,
} from './types';

/**
 * Height the rows may take in the document. Chrome caps an element at about 33.5M px and stops
 * painting ordinary content beyond 2^24 px, while a million 36 px rows need 36M px. Taller grids
 * scroll proportionally: the scrollbar covers this height and maps onto the real one.
 */
const MAX_SCROLL_HEIGHT = 30_000_000;
/** Rows are placed relative to a base that moves in steps this large, keeping positions small. */
const BASE_STEP = 1 << 20;

const s = {
  layout: css({ flex: '1', display: 'flex', minHeight: '0' }),
  frame: css({
    flex: '1',
    display: 'flex',
    flexDirection: 'column',
    minHeight: '0',
    minWidth: '0',
    bg: 'bg.raised.default',
  }),
  viewport: css({ flex: '1', overflow: 'auto', position: 'relative', contain: 'strict' }),
  header: css({
    position: 'sticky',
    top: '0',
    zIndex: '3',
    bg: 'bg.neutral.subtle',
    borderBlockEndWidth: 'divider',
    borderBlockEndStyle: 'solid',
    borderBlockEndColor: 'border.neutral.default',
  }),
  line: css({ display: 'flex' }),
  groupCell: css({
    justifyContent: 'center',
    cursor: 'grab',
    userSelect: 'none',
    '&[data-dragging]': { bg: 'bg.primary.subtle', color: 'fg.neutral.default' },
    fontWeight: 'medium',
    color: 'fg.neutral.muted',
    borderBlockEndWidth: 'divider',
    borderBlockEndStyle: 'solid',
    borderBlockEndColor: 'border.neutral.muted',
  }),
  headerLine: css({ bg: 'inherit' }),
  // Rows are drawn in a layer the size of the viewport that does not scroll with the document; React
  // moves its content. The browser cannot scroll ahead of rendering, so rows are never missing.
  stage: css({ position: 'sticky', overflowY: 'clip' }),
  rowsLayer: css({ position: 'absolute', top: '0', left: '0', willChange: 'transform' }),
  // A zero-height layer stuck to the viewport's top left corner: pinned-lane dividers and edge
  // shadows are drawn once for the viewport instead of once per row.
  edges: css({
    position: 'sticky',
    top: '0',
    insetInlineStart: '0',
    zIndex: '4',
    height: '0',
  }),
  // Marks a pinned lane even when nothing is scrolled underneath. Centered on the boundary, so it
  // is the same on both sides and does not shift the cells.
  divider: css({
    position: 'absolute',
    top: '0',
    width: '[2px]',
    bg: 'border.neutral.strong',
    pointerEvents: 'none',
  }),
  edge: css({
    position: 'absolute',
    top: '0',
    width: '[8px]',
    pointerEvents: 'none',
    opacity: '0',
    transitionProperty: 'opacity',
    transitionDuration: 'fast',
  }),
  edgeLeft: css({
    bgGradient: 'to-r',
    gradientFrom: '[rgb(0 0 0 / 0.12)]',
    gradientTo: 'transparent',
    '[data-scrolled-left] &': { opacity: '1' },
  }),
  edgeRight: css({
    bgGradient: 'to-l',
    gradientFrom: '[rgb(0 0 0 / 0.12)]',
    gradientTo: 'transparent',
    '[data-scrolled-right] &': { opacity: '1' },
  }),
  filterLine: css({
    borderBlockStartWidth: 'divider',
    borderBlockStartStyle: 'solid',
    borderBlockStartColor: 'border.neutral.muted',
  }),
};

// Read by the registered desk sort through `getEngineContext(row)`; sent to the worker once.
const TRADE_CONTEXT: TradeContext = { deskOrder: ['rates', 'fx', 'credit', 'macro', 'equities'] };

export function DataTable({
  config,
  onConfig,
  tab,
  onTab,
}: {
  config: Config;
  onConfig: (config: Config) => void;
  tab: string;
  onTab: (tab: string) => void;
}) {
  const engine = useGridEngine(
    () =>
      createGridEngine<Trade>({
        data: getTrades(config.rows),
        execution: config.worker
          ? {
              worker: () =>
                new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' }),
            }
          : {},
      }),
    { destroyOnUnmount: true },
  );
  const [rules, setRules] = useState<Rules>(NO_RULES);
  const tableColumns = useMemo(() => applyColumnRules(columns, rules), [rules]);
  // One opt-in import per capability; the array stays stable unless a rule changes it.
  const extensions = useMemo(
    () => [
      engineFunctions<Trade>({ context: TRADE_CONTEXT }),
      ...(rules.largeOrLoss ? [engineCustomFilters(largeOrLoss)] : []),
    ],
    [rules.largeOrLoss],
  );
  const table = useEngineTable<Features, Trade>(engine, {
    features,
    columns: tableColumns,
    globalFilterFn: 'tradeSearch',
    extensions,
    initialState: { columnPinning: initialPinning },
  });
  const state = table.store.state;

  const scrollRef = useRef<HTMLDivElement>(null);
  const { width: viewportWidth, height: viewportHeight } = useSize(scrollRef);
  // Real scroll offset per document pixel; above 1 only when the rows exceed MAX_SCROLL_HEIGHT.
  const scale = useRef(1);
  const { rowVirtualizer, window } = useEngineGrid<Trade, HTMLDivElement>(engine, {
    getScrollElement: () => scrollRef.current,
    rows: {
      estimateSize: ROW_HEIGHT,
      overscan: 6,
      observeElementOffset: (instance, onOffset) =>
        observeElementOffset(instance, (offset, scrolling) =>
          onOffset(offset * scale.current, scrolling),
        ),
      scrollToFn: (offset, options, instance) =>
        elementScroll(offset / scale.current, options, instance),
    },
    columns: { overscan: 3 },
  });
  const stageHeight = Math.max(0, viewportHeight - TOP);
  const rowsHeight = Math.min(window.totalHeight, MAX_SCROLL_HEIGHT);
  const realRange = window.totalHeight - stageHeight;
  const documentRange = rowsHeight - stageHeight;
  const ratio = documentRange > 0 && realRange > documentRange ? realRange / documentRange : 1;
  useLayoutEffect(() => {
    scale.current = ratio;
  }, [ratio]);
  const offset = rowVirtualizer.scrollOffset ?? 0;
  const base = Math.floor(offset / BASE_STEP) * BASE_STEP;

  const [live, setLive] = useState(false);
  const [editing, setEditing] = useState<{ rowId: RowId; columnId: string } | null>(null);
  const [dragging, setDragging] = useState<Drag | null>(null);
  const [menu, setMenu] = useState<{ columnId: string; rect: DOMRect } | null>(null);
  // Selecting every row must not create a million entries, so "all" is a flag with exceptions.
  const [selection, setSelection] = useState<Selection>(NO_SELECTION);
  useLiveUpdates(engine, live);

  const isSelected = (id: RowId) => selection.all !== selection.ids.has(id);
  const rootCount = engine.access.rows.getRootCount();
  const selectedCount = selection.all ? rootCount - selection.ids.size : selection.ids.size;
  // Stable callbacks, so memoized rows are not re-rendered for new function identities.
  const toggleRow = useCallback(
    (id: RowId) =>
      setSelection((old) => {
        const ids = new Set(old.ids);
        if (ids.has(id)) ids.delete(id);
        else ids.add(id);
        return { all: old.all, ids };
      }),
    [],
  );
  // TanStack returns a new table object whenever its options change, which is every render; rows
  // reach it through a ref so their callback stays the same.
  const tableRef = useRef(table);
  useLayoutEffect(() => {
    tableRef.current = table;
  });
  const toggleExpanded = useCallback(
    (id: string) =>
      tableRef.current.setExpanded((old: ExpandedState) => {
        const current = old === true ? {} : old;
        return { ...current, [id]: !current[id] };
      }),
    [],
  );
  const startEditing = useCallback(
    (rowId: RowId, columnId: string) => setEditing({ rowId, columnId }),
    [],
  );
  const stopEditing = useCallback(() => setEditing(null), []);
  const openMenu = useCallback(
    (columnId: string, rect: DOMRect) => setMenu({ columnId, rect }),
    [],
  );
  const closeMenu = useCallback(() => setMenu(null), []);
  const clearSelection = useCallback(() => setSelection(NO_SELECTION), []);
  const deleteSelection = useMemo(
    () =>
      selection.all
        ? undefined
        : () => {
            engine.data.delete([...selection.ids]);
            setSelection(NO_SELECTION);
          },
    [engine, selection],
  );

  const leftWidth = engine.access.columns.getRegion('left').totalSize;
  const rightWidth = engine.access.columns.getRegion('right').totalSize;
  const centerWidth = engine.access.columns.getRegion('center').totalSize;
  const totalWidth = GUTTER + leftWidth + centerWidth + rightWidth;

  // Pinned columns live in `position: sticky` lanes: the browser keeps them in place while
  // scrolling instead of React re-positioning them a frame late. Each x is relative to its lane.
  const lanes = {
    left: window.left.map((column) => ({ column, x: GUTTER + column.start })),
    center: window.center.map(({ item, column }) => ({ column, x: item.start - leftWidth })),
    right: window.right.map((column) => ({ column, x: column.start })),
  };
  const layout: LaneLayout = { ...lanes, leftWidth, centerWidth, rightWidth };
  const layoutKey = [lanes.left, lanes.center, lanes.right]
    .map((lane) => lane.map(({ column, x }) => `${column.id}@${x}+${column.size}`).join(' '))
    .join('|');
  const line = (
    gutter: ReactNode,
    render: (entries: Placed[], region: Region) => ReactNode,
    height: number,
  ) => <Lanes layout={layout} height={height} gutter={gutter} render={render} />;

  // Overlays span the viewport, or the rows when they are fewer.
  const overlayHeight = `min(100dvh, ${window.totalHeight + TOP}px)`;
  // Edge shadows follow the scroll position through data attributes, without a re-render. The
  // widths come from layout state React already has: reading scrollWidth here would force a
  // synchronous layout on every scroll frame.
  const markEdges = (el: HTMLElement) => {
    el.toggleAttribute('data-scrolled-left', el.scrollLeft > 0);
    el.toggleAttribute('data-scrolled-right', el.scrollLeft + viewportWidth < totalWidth - 1);
  };
  const onScroll = (event: React.UIEvent<HTMLDivElement>) => {
    markEdges(event.currentTarget);
    if (menu) setMenu(null);
  };
  useEffect(
    function syncEdges() {
      const el = scrollRef.current;
      if (!el) return;
      el.toggleAttribute('data-scrolled-left', el.scrollLeft > 0);
      el.toggleAttribute('data-scrolled-right', el.scrollLeft + viewportWidth < totalWidth - 1);
    },
    [totalWidth, viewportWidth],
  );

  // Header groups span runs of adjacent columns per lane, so pinning or reordering a column out
  // of its group splits the group label instead of stretching it over foreign columns.
  const groupLine = (t: Table) => {
    const spans = (entries: Placed[], region: Region) => {
      const out: { id: string; label: string; x: number; width: number; leaves: string[] }[] = [];
      for (const { column, x } of entries) {
        const parent = t.getColumn(column.id)?.parent;
        const last = out.at(-1);
        if (!parent) continue;
        if (last !== undefined && last.id === parent.id && last.x + last.width === x) {
          last.width += column.size;
          last.leaves.push(column.id);
        } else {
          out.push({
            id: parent.id,
            label: String(parent.columnDef.header ?? parent.id),
            x,
            width: column.size,
            leaves: [column.id],
          });
        }
      }
      return out.map((span) => (
        <div
          key={`${span.id}:${span.x}`}
          className={cx(shared.cell, s.groupCell)}
          style={{ left: span.x, width: span.width }}
          data-group-region={region}
          data-leaves={span.leaves.join(',')}
          data-dragging={
            dragging?.unit === 'group' && dragging.ids[0] === span.leaves[0] ? '' : undefined
          }
          // Dragging a group header moves all of its columns in this region as one block.
          draggable
          onDragStart={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setDragImage(
              event.currentTarget,
              event.clientX - rect.left,
              event.clientY - rect.top,
            );
            startPointerTracking(event.clientX);
            setDragging({ unit: 'group', ids: span.leaves, region });
          }}
          onDragEnd={() => setDragging(null)}
        >
          {span.label}
        </div>
      ));
    };
    return line(null, spans, GROUP_HEIGHT);
  };

  const headerChecked =
    selectedCount === 0 ? false : selectedCount === rootCount ? true : 'indeterminate';

  return (
    <div className={s.layout}>
      <main className={s.frame}>
        <Toolbar
          table={table}
          state={state}
          live={live}
          onLive={setLive}
          selected={selectedCount}
          onClearSelection={clearSelection}
          onDeleteSelection={deleteSelection}
        />
        <div ref={scrollRef} className={s.viewport} onScroll={onScroll}>
          {/* `clip` keeps resize handles at the last edge from widening the scroll range (which would
            shift every sticky lane at the far end) without breaking sticky positioning. */}
          <div
            style={{
              width: totalWidth,
              height: rowsHeight + TOP,
              position: 'relative',
              overflow: 'clip',
            }}
          >
            <div className={s.edges} style={{ width: Math.min(viewportWidth, totalWidth) }}>
              <div
                className={cx(s.edge, s.edgeLeft)}
                style={{ left: GUTTER + leftWidth, height: overlayHeight }}
              />
              <div
                className={s.divider}
                style={{ left: GUTTER + leftWidth - 1, height: overlayHeight }}
              />
              {rightWidth > 0 && (
                <>
                  <div
                    className={cx(s.edge, s.edgeRight)}
                    style={{
                      left: Math.min(viewportWidth, totalWidth) - rightWidth - 8,
                      height: overlayHeight,
                    }}
                  />
                  <div
                    className={s.divider}
                    style={{
                      left: Math.min(viewportWidth, totalWidth) - rightWidth - 1,
                      height: overlayHeight,
                    }}
                  />
                </>
              )}
            </div>
            <div
              className={s.header}
              style={{ width: totalWidth }}
              onDragOver={(event) => {
                if (!dragging) return;
                event.preventDefault();
                reorderTo(table, state, dragging, event);
              }}
              onDrop={(event) => event.preventDefault()}
            >
              <div className={cx(s.line, s.headerLine)} style={{ height: GROUP_HEIGHT }}>
                {groupLine(table)}
              </div>
              <div className={cx(s.line, s.headerLine)} style={{ height: HEADER_HEIGHT }}>
                {line(
                  <SelectAll checked={headerChecked} onChange={setSelection} />,
                  (entries) =>
                    entries.map(({ column, x }) => (
                      <HeaderCell
                        key={column.id}
                        table={table}
                        state={state}
                        column={column}
                        x={x}
                        // The live view of the dragged column: its index follows each move.
                        dragging={dragging?.ids.includes(column.id) === true}
                        onDragging={setDragging}
                        onMenu={openMenu}
                      />
                    )),
                  HEADER_HEIGHT,
                )}
              </div>
              <div
                className={cx(s.line, s.headerLine, s.filterLine)}
                style={{ height: FILTER_HEIGHT }}
              >
                {line(
                  null,
                  (entries) =>
                    entries.map(({ column, x }) => (
                      <FilterCell
                        key={column.id}
                        table={table}
                        state={state}
                        column={column}
                        x={x}
                      />
                    )),
                  FILTER_HEIGHT,
                )}
              </div>
            </div>
            <div className={s.stage} style={{ top: TOP, height: stageHeight, width: totalWidth }}>
              <div
                className={s.rowsLayer}
                style={{ width: totalWidth, transform: `translateY(${base - offset}px)` }}
              >
                {window.rows.map(({ item, row }) => (
                  <BodyRow
                    key={item.key}
                    engine={engine}
                    row={row}
                    index={item.index}
                    start={item.start - base}
                    width={totalWidth}
                    layout={layout}
                    layoutKey={layoutKey}
                    selected={row.kind === 'data' && isSelected(row.id)}
                    editing={editing !== null && editing.rowId === row.id ? editing.columnId : null}
                    dragged={dragging?.ids.join(',') ?? ''}
                    onToggleRow={toggleRow}
                    onEdit={startEditing}
                    onDone={stopEditing}
                    onToggleExpanded={toggleExpanded}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
        <ColumnMenu table={table} state={state} menu={menu} onClose={closeMenu} />
        <StatusBar
          engine={engine}
          rendered={rowVirtualizer.getVirtualItems().length}
          columns={window.columns.length}
        />
      </main>
      <Inspector
        engine={engine}
        table={table}
        state={state}
        rules={rules}
        onRules={setRules}
        config={config}
        onConfig={onConfig}
        tab={tab}
        onTab={onTab}
      />
    </div>
  );
}

/** The header checkbox; memoized because the table re-renders on every scroll frame. */
const SelectAll = memo(function SelectAll(props: {
  checked: boolean | 'indeterminate';
  onChange: (selection: Selection) => void;
}) {
  return (
    <Checkbox
      aria-label="Select all rows"
      checked={props.checked}
      onCheckedChange={() =>
        props.onChange(props.checked === true ? NO_SELECTION : { all: true, ids: new Set() })
      }
    />
  );
});
