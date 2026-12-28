import type { ColumnView } from '@grid-engine/core';
import { useRef, useState } from 'react';
import type { DragEvent, PointerEvent } from 'react';

import { css, cx } from '#styled-system/css/index.js';

import type { Table, TableState, Trade } from '@/entities/trade';
import { memoIgnoringTable } from '@/shared/lib';
import { Button, Icon } from '@/shared/ui';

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
    '&:not([data-sorted]) svg': { opacity: '0' },
    '&:not([data-sorted]):hover svg': { opacity: '0.5' },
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
    height: 'full',
    cursor: 'col-resize',
    touchAction: 'none',
    _after: {
      content: '""',
      position: 'absolute',
      insetInlineStart: '[4px]',
      top: '0',
      width: '[2px]',
      height: 'full',
      bg: 'bg.primary.default',
      opacity: '0',
      transitionProperty: 'opacity',
      transitionDuration: 'fast',
    },
    '&:hover::after, &[data-active]::after': { opacity: '1' },
  }),
};

export type Region = 'left' | 'center' | 'right';

/** What is being dragged: one column, or the columns of a group header, within one region. */
export interface Drag {
  unit: 'column' | 'group';
  /** Leaf columns that move together, in their current order. */
  ids: readonly string[];
  region: Region;
}

interface Unit {
  first: string;
  last: string;
  rect: DOMRect;
}

/** Columns or group spans of a region that are not part of the dragged block, left to right. */
function unitsOf(container: HTMLElement, drag: Drag): Unit[] {
  const moving = new Set(drag.ids);
  const units: Unit[] = [];
  if (drag.unit === 'column') {
    for (const cell of container.querySelectorAll<HTMLElement>(`[data-region="${drag.region}"]`)) {
      const id = cell.dataset['col'];
      if (id === undefined || moving.has(id)) continue;
      units.push({ first: id, last: id, rect: cell.getBoundingClientRect() });
    }
  } else {
    for (const cell of container.querySelectorAll<HTMLElement>(
      `[data-group-region="${drag.region}"]`,
    )) {
      const leaves = (cell.dataset['leaves'] ?? '').split(',').filter((id) => id !== '');
      const first = leaves[0];
      const last = leaves.at(-1);
      if (first === undefined || last === undefined || leaves.some((id) => moving.has(id))) {
        continue;
      }
      units.push({ first, last, rect: cell.getBoundingClientRect() });
    }
  }
  return units.sort((a, b) => a.rect.left - b.rect.left);
}

let lastPointerX: number | undefined;

/** Call when a drag starts, so the first move has a direction. */
export function startPointerTracking(x: number): void {
  lastPointerX = x;
}

/**
 * Pointer-based reordering: the dragged block takes a neighbor's slot as soon as the pointer
 * crosses into that neighbor (a column, or a group when a group header is dragged). Only moves in
 * the direction the pointer travels count, so passing a wider neighbor does not swap straight
 * back while the pointer is still over it. Blocks stay in their own pinned region; a single column
 * may leave its group, which then splits.
 */
export function reorderTo(
  table: Table,
  state: TableState,
  drag: Drag,
  event: DragEvent<HTMLElement>,
) {
  if (!(event.currentTarget instanceof HTMLElement)) return;
  const x = event.clientX;
  const direction = lastPointerX === undefined ? 0 : Math.sign(x - lastPointerX);
  lastPointerX = x;
  if (direction === 0) return;

  const container = event.currentTarget;
  const blockLeft = Math.min(
    ...drag.ids.map(
      (id) =>
        container.querySelector(`[data-col="${id}"]`)?.getBoundingClientRect().left ?? Infinity,
    ),
  );
  const target = unitsOf(container, drag).find(
    (unit) => unit.rect.left <= x && x < unit.rect.right,
  );
  if (!target) return;
  const after = target.rect.left > blockLeft;
  if ((after && direction < 0) || (!after && direction > 0)) return;
  const anchor = target;
  const before = !after;

  const moving = new Set(drag.ids);
  const place = (order: readonly string[]) => {
    const block = order.filter((id) => moving.has(id));
    const next = order.filter((id) => !moving.has(id));
    const at = before ? next.indexOf(anchor.first) : next.indexOf(anchor.last) + 1;
    next.splice(at, 0, ...block);
    return next.join() === order.join() ? null : next;
  };
  if (drag.region === 'center') {
    const order =
      state.columnOrder.length > 0
        ? state.columnOrder
        : table.getAllLeafColumns().map((column) => column.id);
    const next = place(order);
    if (next) table.setColumnOrder(next);
    return;
  }
  const side = drag.region === 'left' ? 'start' : 'end';
  const next = place(state.columnPinning[side]);
  if (next) table.setColumnPinning({ ...state.columnPinning, [side]: next });
}

export interface HeaderCellProps {
  table: Table;
  state: TableState;
  column: ColumnView<Trade>;
  x: number;
  dragging: boolean;
  onDragging: (drag: Drag | null) => void;
  onMenu: (columnId: string, rect: DOMRect) => void;
}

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
  const sortIndex = state.sorting.length > 1 ? (tableColumn?.getSortIndex() ?? -1) : -1;

  return (
    <div
      data-col={column.id}
      data-region={column.pinned || 'center'}
      data-dragging={dragging ? '' : undefined}
      aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : undefined}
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
        onDragEnd={() => onDragging(null)}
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
        aria-label={`${label} column menu`}
        onClick={(event) => onMenu(column.id, event.currentTarget.getBoundingClientRect())}
      >
        <Icon name="more" />
      </Button>
      <Resizer table={table} id={column.id} size={column.size} />
    </div>
  );
}

function Resizer({ table, id, size }: { table: Table; id: string; size: number }) {
  const start = useRef<{ x: number; size: number } | null>(null);
  const [active, setActive] = useState(false);
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = { x: event.clientX, size };
    setActive(true);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!start.current) return;
    const next = Math.max(64, Math.round(start.current.size + event.clientX - start.current.x));
    table.setColumnSizing((previous: Record<string, number>) => ({ ...previous, [id]: next }));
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
      onPointerUp={() => {
        start.current = null;
        setActive(false);
      }}
    />
  );
}

export const HeaderCell = memoIgnoringTable(HeaderCellView);
