import { infoOf } from '@/entities/trade';
import type { Table, TableState } from '@/entities/trade';
import { memoIgnoringTable } from '@/shared/lib';
import { Menu } from '@/shared/ui';
import type { MenuGroup } from '@/shared/ui';

export interface ColumnMenuProps {
  table: Table;
  state: TableState;
  menu: { columnId: string; rect: DOMRect } | undefined;
  onClose: () => void;
}

/** One menu for every column, placed at the clicked header button. */
function ColumnMenuView({ table, state, menu, onClose }: ColumnMenuProps) {
  const id = menu?.columnId ?? '';
  const tableColumn = menu ? table.getColumn(id) : undefined;
  const info = infoOf(tableColumn?.columnDef.meta);
  const pinned = state.columnPinning.start.includes(id)
    ? 'start'
    : state.columnPinning.end.includes(id)
      ? 'end'
      : undefined;
  const sorted = tableColumn?.getIsSorted();
  const grouped = state.grouping.includes(id);

  const pin = (side: 'start' | 'end' | undefined) => {
    const start = state.columnPinning.start.filter((entry) => entry !== id);
    const end = state.columnPinning.end.filter((entry) => entry !== id);
    if (side === 'start') start.push(id);
    if (side === 'end') end.unshift(id);
    table.setColumnPinning({ start, end });
  };
  const actions: Record<string, () => void> = {
    asc: () => table.setSorting([{ id, desc: false }]),
    desc: () => table.setSorting([{ id, desc: true }]),
    unsort: () => table.setSorting(state.sorting.filter((entry) => entry.id !== id)),
    left: () => pin('start'),
    right: () => pin('end'),
    unpin: () => pin(undefined),
    group: () =>
      table.setGrouping(
        grouped ? state.grouping.filter((entry) => entry !== id) : [...state.grouping, id],
      ),
    hide: () =>
      table.setColumnVisibility((previous: Record<string, boolean>) => ({
        ...previous,
        [id]: false,
      })),
  };

  const groups: MenuGroup[] = [
    {
      label: 'Sort',
      items: [
        { value: 'asc', label: 'Ascending', disabled: sorted === 'asc' },
        { value: 'desc', label: 'Descending', disabled: sorted === 'desc' },
        { value: 'unsort', label: 'Clear sort', disabled: !sorted },
      ],
    },
    {
      label: 'Pin',
      items: [
        { value: 'left', label: 'Pin to left', disabled: pinned === 'start' },
        { value: 'right', label: 'Pin to right', disabled: pinned === 'end' },
        { value: 'unpin', label: 'Unpin', disabled: pinned === undefined },
      ],
    },
    {
      items: [
        ...(info?.groupable
          ? [{ value: 'group', label: grouped ? 'Ungroup' : 'Group by this column' }]
          : []),
        { value: 'hide', label: 'Hide column' },
      ],
    },
  ];
  return (
    <Menu
      aria-label="Column menu"
      anchor={menu?.rect}
      groups={groups}
      onSelect={(value) => actions[value]?.()}
      onClose={onClose}
    />
  );
}

export const ColumnMenu = memoIgnoringTable(ColumnMenuView);
