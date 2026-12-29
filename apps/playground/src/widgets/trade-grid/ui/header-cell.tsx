import type { ColumnView } from '@grid-engine/core';
import { useRef, useState } from 'react';
import type { PointerEvent } from 'react';

import { css, cx } from '#styled-system/css/index.js';

import { MIN_COLUMN_WIDTH } from '@/entities/trade';
import type { Table, TableState, Trade } from '@/entities/trade';
import { memoIgnoringTable } from '@/shared/lib';
import { Button, Icon } from '@/shared/ui';

import { startPointerTracking } from '../lib/reorder';
import type { Drag } from '../lib/reorder';
import { shared } from './styles';

const s = {
  head: css({
    // The resize handle reaches past the cell edge; the title clips its own text.
    overflow: 'visible',
    gap: 'gap.inline',
    paddingInlineEnd: 'padding.compact',
    fontWeight: 'medium',
    color: 'fg.neutral.muted',
    userSelect: 'none',
    '&[data-dragging]': { bg: 'bg.primary.subtle', color: 'fg.neutral.default' },
  }),
  headTitle: css({
    display: 'flex',
    alignItems: 'center',
    gap: 'gap.inline',
    flex: '1',
    minWidth: '0',
    cursor: 'pointer',
    '& > span:first-child': { overflow: 'hidden', textOverflow: 'ellipsis' },
    '& svg': { width: 'icon.xs', height: 'icon.xs', flex: 'none' },
    '&:not([data-sorted]) svg': { opacity: 0 },
    '&:not([data-sorted]):hover svg': { opacity: 0.5 },
    '&[data-sorted]': { color: 'fg.neutral.default' },
  }),
  sortIndex: css({ textStyle: 'detail', color: 'fg.neutral.muted' }),
  // Straddles the boundary with the next column; the visible line sits on the divider itself.
  resizer: css({
    position: 'absolute',
    insetInlineEnd: '[-5px]',
    top: '0',
    zIndex: '1',
    width: '[10px]',
    height: 'fill',
    cursor: 'col-resize',
    touchAction: 'none',
    _after: {
      content: '""',
      position: 'absolute',
      insetInlineStart: '[4px]',
      top: '0',
      width: '[2px]',
      height: 'fill',
      bg: 'bg.primary.default',
      opacity: 0,
      transitionProperty: 'opacity',
      transitionDuration: 'interaction',
    },
    '&:hover::after, &[data-active]::after': { opacity: 1 },
  }),
};

export interface HeaderCellProps {
  table: Table;
  state: TableState;
  column: ColumnView<Trade>;
  x: number;
  dragging: boolean;
  onDragging: (drag: Drag | undefined) => void;
  onMenu: (columnId: string, rect: DOMRect) => void;
}

/** A column header: click to sort, drag to reorder or resize, and a button for the menu. */
function HeaderCellView({
  table,
  state,
  column,
  x,
  dragging,
  onDragging,
  onMenu,
}: HeaderCellProps) {
  const tableColumn = table.getColumn(column.id);
  const label = String(tableColumn?.columnDef.header ?? column.id);
  const sorted = tableColumn?.getIsSorted();
  const order =
    sorted === 'asc' ? ', sorted ascending' : sorted === 'desc' ? ', sorted descending' : '';
  const sortIndex = state.sorting.length > 1 ? (tableColumn?.getSortIndex() ?? -1) : -1;

  return (
    <div
      data-col={column.id}
      data-region={column.pinned || 'center'}
      data-dragging={dragging ? '' : undefined}
      className={cx(shared.cell, s.head)}
      style={{ left: x, width: column.size }}
    >
      {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- a pointer shortcut: the column menu sorts from the keyboard */}
      <span
        className={s.headTitle}
        data-sorted={sorted ? '' : undefined}
        // Only the title drags: a draggable cell would start a native drag from the resize handle.
        draggable
        onDragStart={(event) => {
          const cell = event.currentTarget.parentElement ?? event.currentTarget;
          const rect = cell.getBoundingClientRect();
          event.dataTransfer.effectAllowed = 'move';
          // The whole header follows the pointer, held where it was grabbed.
          event.dataTransfer.setDragImage(
            cell,
            event.clientX - rect.left,
            event.clientY - rect.top,
          );
          startPointerTracking(event.clientX);
          onDragging({ unit: 'column', ids: [column.id], region: column.pinned || 'center' });
        }}
        onDragEnd={() => onDragging(undefined)}
        onClick={tableColumn?.getToggleSortingHandler()}
        title="Click to sort · Shift+click to add · drag to reorder"
      >
        <span>{label}</span>
        <Icon name={sorted === 'asc' ? 'sortAsc' : sorted === 'desc' ? 'sortDesc' : 'sortable'} />
        {sortIndex >= 0 && <span className={s.sortIndex}>{sortIndex + 1}</span>}
      </span>
      <Button
        variant="ghost"
        tone={sorted || column.pinned ? 'primary' : 'neutral'}
        size="xs"
        aria-label={`${label} column menu${order}`}
        onClick={(event) => onMenu(column.id, event.currentTarget.getBoundingClientRect())}
      >
        <Icon name="more" />
      </Button>
      <Resizer table={table} id={column.id} size={column.size} />
    </div>
  );
}

interface ResizerProps {
  table: Table;
  id: string;
  size: number;
}

/** The handle on the edge between two columns; dragging it sets the width of the left one. */
function Resizer({ table, id, size }: ResizerProps) {
  const start = useRef<{ x: number; size: number }>(undefined);
  const [active, setActive] = useState(false);
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = { x: event.clientX, size };
    setActive(true);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!start.current) return;
    const next = Math.max(
      MIN_COLUMN_WIDTH,
      Math.round(start.current.size + event.clientX - start.current.x),
    );
    table.setColumnSizing((previous: Record<string, number>) => ({ ...previous, [id]: next }));
  };
  const stop = () => {
    start.current = undefined;
    setActive(false);
  };
  return (
    <div
      className={s.resizer}
      data-active={active ? '' : undefined}
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a drag handle, not a thematic break
      role="separator"
      aria-orientation="vertical"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={stop}
      onPointerCancel={stop}
    />
  );
}

export const HeaderCell = memoIgnoringTable(HeaderCellView);
