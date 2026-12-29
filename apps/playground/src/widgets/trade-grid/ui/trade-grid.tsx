import { useEngineGrid } from '@grid-engine/adapter-tanstack-virtual/react';
import type { GridEngine, RowId } from '@grid-engine/core';
import { useEngineQueryState } from '@grid-engine/react';
import type { ExpandedState } from '@tanstack/react-table';
import { elementScroll, observeElementOffset } from '@tanstack/react-virtual';
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Dispatch, ReactNode, SetStateAction, UIEvent } from 'react';

import { css, cx } from '#styled-system/css/index.js';

import type { Table, Trade } from '@/entities/trade';
import { useSize } from '@/shared/lib';
import { Checkbox, Hint } from '@/shared/ui';

import { reorderTo, startPointerTracking } from '../lib/reorder';
import type { Drag } from '../lib/reorder';
import {
  FILTER_HEIGHT,
  GROUP_HEIGHT,
  GUTTER,
  HEADER_HEIGHT,
  NO_SELECTION,
  ROW_HEIGHT,
  TOP,
} from '../model/layout';
import type { Placed, Region, Selection } from '../model/layout';
import { BodyRow } from './body-row';
import { ColumnMenu } from './column-menu';
import { FilterCell } from './filter-cell';
import { HeaderCell } from './header-cell';
import { Lanes } from './lanes';
import type { LaneLayout } from './lanes';
import { shared } from './styles';

/**
 * Height the rows may take in the document. Chrome caps an element at about 33.5M px and stops
 * painting ordinary content beyond 2^24 px, while a million 36 px rows need 36M px. Taller grids
 * scroll proportionally: the scrollbar covers this height and maps onto the real one.
 */
const MAX_SCROLL_HEIGHT = 30_000_000;
/** Rows are placed relative to a base that moves in steps this large, keeping positions small. */
const BASE_STEP = 1 << 20;

const s = {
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
  // Keeps the label of a wide group between the pinned lanes while its columns scroll.
  groupLabel: css({ position: 'sticky' }),
  headerLine: css({ bg: 'inherit' }),
  // Rows are drawn in a layer the size of the viewport that does not scroll with the document; React
  // moves its content. The browser cannot scroll ahead of rendering, so rows are never missing.
  stage: css({ position: 'sticky', overflowY: 'clip' }),
  rowsLayer: css({ position: 'absolute', top: '0', left: '0', willChange: 'transform' }),
  // Stays at the left edge of the viewport while the wide document scrolls sideways.
  empty: css({
    position: 'sticky',
    insetInlineStart: '0',
    width: '[fit-content]',
    padding: 'padding.surface',
  }),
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
    opacity: 0,
    transitionProperty: 'opacity',
    transitionDuration: 'interaction',
  }),
  edgeLeft: css({
    bgGradient: 'to-r',
    gradientFrom: '[rgb(0 0 0 / 0.12)]',
    gradientTo: 'transparent',
    '[data-scrolled-left] &': { opacity: 1 },
  }),
  edgeRight: css({
    bgGradient: 'to-l',
    gradientFrom: '[rgb(0 0 0 / 0.12)]',
    gradientTo: 'transparent',
    '[data-scrolled-right] &': { opacity: 1 },
  }),
  filterLine: css({
    borderBlockStartWidth: 'divider',
    borderBlockStartStyle: 'solid',
    borderBlockStartColor: 'border.neutral.muted',
  }),
};

export interface TradeGridProps {
  engine: GridEngine<Trade>;
  table: Table;
  selection: Selection;
  selectedCount: number;
  onSelection: Dispatch<SetStateAction<Selection>>;
  /** Drawn under the rows, told how many rows and columns are rendered. */
  renderFooter: (rendered: number, columns: number) => ReactNode;
}

/**
 * Shows an edge shadow on each side with more columns to scroll to, through data attributes and
 * without a re-render. The widths come from layout state React already has: reading `scrollWidth`
 * here would force a synchronous layout on every scroll frame.
 */
function markEdges(element: HTMLElement, viewportWidth: number, totalWidth: number): void {
  element.toggleAttribute('data-scrolled-left', element.scrollLeft > 0);
  element.toggleAttribute(
    'data-scrolled-right',
    element.scrollLeft + viewportWidth < totalWidth - 1,
  );
}

/** The table itself: header, filters and the rows on screen, virtualized both ways. */
export function TradeGrid({
  engine,
  table,
  selection,
  selectedCount,
  onSelection,
  renderFooter,
}: TradeGridProps) {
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

  const [editing, setEditing] = useState<{ rowId: RowId; columnId: string }>();
  const [dragging, setDragging] = useState<Drag>();
  const [menu, setMenu] = useState<{ columnId: string; rect: DOMRect }>();

  const isSelected = (id: RowId) => selection.all !== selection.ids.has(id);
  const rootCount = engine.access.rows.getRootCount();
  // Stable callbacks, so memoized rows are not re-rendered for new function identities.
  const toggleRow = useCallback(
    (id: RowId) =>
      onSelection((previous) => {
        const ids = new Set(previous.ids);
        if (ids.has(id)) ids.delete(id);
        else ids.add(id);
        return { all: previous.all, ids };
      }),
    [onSelection],
  );
  // TanStack returns a new table object whenever its options change, which is every render; rows
  // reach it through a ref so their callback stays the same.
  const tableRef = useRef(table);
  useLayoutEffect(() => {
    tableRef.current = table;
  });
  const toggleExpanded = useCallback(
    (id: string) =>
      tableRef.current.setExpanded((previous: ExpandedState) => {
        const current = previous === true ? {} : previous;
        return { ...current, [id]: !current[id] };
      }),
    [],
  );
  const startEditing = useCallback(
    (rowId: RowId, columnId: string) => setEditing({ rowId, columnId }),
    [],
  );
  const stopEditing = useCallback(() => setEditing(undefined), []);
  const openMenu = useCallback(
    (columnId: string, rect: DOMRect) => setMenu({ columnId, rect }),
    [],
  );
  const closeMenu = useCallback(() => setMenu(undefined), []);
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
  const onScroll = (event: UIEvent<HTMLDivElement>) => {
    markEdges(event.currentTarget, viewportWidth, totalWidth);
    if (menu) setMenu(undefined);
  };
  useEffect(() => {
    const element = scrollRef.current;
    if (element) markEdges(element, viewportWidth, totalWidth);
  }, [totalWidth, viewportWidth]);

  // Header groups span runs of adjacent columns per lane, so pinning or reordering a column out
  // of its group splits the group label instead of stretching it over foreign columns.
  const groupLine = () => {
    const spans = (entries: Placed[], region: Region) => {
      const out: { id: string; label: string; x: number; width: number; leaves: string[] }[] = [];
      for (const { column, x } of entries) {
        const parent = table.getColumn(column.id)?.parent;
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
          onDragEnd={() => setDragging(undefined)}
        >
          <span
            className={s.groupLabel}
            style={
              region === 'center'
                ? { left: GUTTER + leftWidth + 8, right: rightWidth + 8 }
                : { position: 'static' }
            }
          >
            {span.label}
          </span>
        </div>
      ));
    };
    return line(null, spans, GROUP_HEIGHT);
  };

  const headerChecked =
    selectedCount === 0 ? false : selectedCount === rootCount ? true : 'indeterminate';

  return (
    <>
      <div ref={scrollRef} className={s.viewport} onScroll={onScroll}>
        {/* `clip` keeps resize handles at the last edge from widening the scroll range (which would
            shift every sticky lane at the far end) without breaking sticky positioning. */}
        <div
          style={{
            width: totalWidth,
            // Without rows the document still fills the viewport, so the notice is not clipped.
            height: (rootCount === 0 ? stageHeight : rowsHeight) + TOP,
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
              {groupLine()}
            </div>
            <div className={cx(s.line, s.headerLine)} style={{ height: HEADER_HEIGHT }}>
              {line(
                <SelectAll checked={headerChecked} onChange={onSelection} />,
                (entries) =>
                  entries.map(({ column, x }) => (
                    <HeaderCell
                      key={column.id}
                      table={table}
                      state={state}
                      column={column}
                      x={x}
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
                    <FilterCell key={column.id} table={table} state={state} column={column} x={x} />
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
                  expanded={row.isExpanded}
                  editing={editing?.rowId === row.id ? editing.columnId : undefined}
                  dragged={dragging?.ids.join(',') ?? ''}
                  onToggleRow={toggleRow}
                  onEdit={startEditing}
                  onDone={stopEditing}
                  onToggleExpanded={toggleExpanded}
                />
              ))}
            </div>
            {rootCount === 0 && <EmptyNotice engine={engine} />}
          </div>
        </div>
      </div>
      <ColumnMenu table={table} state={state} menu={menu} onClose={closeMenu} />
      {renderFooter(rowVirtualizer.getVirtualItems().length, window.columns.length)}
    </>
  );
}

interface EmptyNoticeProps {
  engine: GridEngine<Trade>;
}

/** Says why there are no rows, once the query that found none has finished. */
function EmptyNotice({ engine }: EmptyNoticeProps) {
  const query = useEngineQueryState(engine);
  if (query.status !== 'idle' || query.location === undefined) return null;
  return (
    <div className={s.empty}>
      <Hint>{engine.data.size === 0 ? 'No rows' : 'No matches'}</Hint>
    </div>
  );
}

interface SelectAllProps {
  checked: boolean | 'indeterminate';
  onChange: (selection: Selection) => void;
}

/** The header checkbox; memoized because the table re-renders on every scroll frame. */
function SelectAllView({ checked, onChange }: SelectAllProps) {
  return (
    <Checkbox
      aria-label="Select all rows"
      checked={checked}
      onCheckedChange={() =>
        onChange(checked === true ? NO_SELECTION : { all: true, ids: new Set() })
      }
    />
  );
}

const SelectAll = memo(SelectAllView);
