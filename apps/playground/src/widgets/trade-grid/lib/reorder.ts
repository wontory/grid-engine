import type { DragEvent } from 'react';

import type { Table, TableState } from '@/entities/trade';

import type { Region } from '../model/layout';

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
): void {
  const x = event.clientX;
  const direction = lastPointerX === undefined ? 0 : Math.sign(x - lastPointerX);
  lastPointerX = x;
  if (direction === 0) return;

  const container = event.currentTarget;
  const blockLeft = Math.min(
    ...drag.ids.map(
      (id) =>
        container.querySelector(`[data-col="${id}"]`)?.getBoundingClientRect().left ??
        Number.POSITIVE_INFINITY,
    ),
  );
  const target = unitsOf(container, drag).find(
    (unit) => unit.rect.left <= x && x < unit.rect.right,
  );
  if (!target) return;
  const after = target.rect.left > blockLeft;
  if ((after && direction < 0) || (!after && direction > 0)) return;

  const moving = new Set(drag.ids);
  const place = (order: readonly string[]) => {
    const block = order.filter((id) => moving.has(id));
    const next = order.filter((id) => !moving.has(id));
    const at = after ? next.indexOf(target.last) + 1 : next.indexOf(target.first);
    next.splice(at, 0, ...block);
    return next.join() === order.join() ? undefined : next;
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
