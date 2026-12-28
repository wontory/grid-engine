import type { GridEngine, RowId, RowView } from '@grid-engine/core';
import { memo } from 'react';

import { css, cx } from '#styled-system/css/index.js';

import { columnInfo } from '@/entities/trade';
import type { Trade } from '@/entities/trade';
import { RowCheckbox } from '@/shared/ui';

import { ROW_HEIGHT } from '../model/layout';
import { BodyCell } from './body-cell';
import { Lanes } from './lanes';
import type { LaneLayout } from './lanes';

const s = {
  line: css({ display: 'flex' }),
  row: css({
    position: 'absolute',
    top: '0',
    left: '0',
    bg: 'bg.raised.default',
    borderBlockEndWidth: 'divider',
    borderBlockEndStyle: 'solid',
    borderBlockEndColor: 'border.neutral.muted',
    '&[data-stripe]': { bg: 'bg.neutral.subtle' },
    _hover: { bg: 'bg.neutral.muted' },
    '&[data-selected], &[data-selected]:hover': { bg: 'bg.primary.subtle' },
    '&[data-kind=group]': { bg: 'bg.neutral.muted', fontWeight: 'medium' },
  }),
};

export interface BodyRowProps {
  engine: GridEngine<Trade>;
  row: RowView<Trade>;
  index: number;
  start: number;
  width: number;
  layout: LaneLayout;
  /** Changes whenever `layout` does; compared instead of the layout arrays themselves. */
  layoutKey: string;
  selected: boolean;
  /** Whether a group row is open. The row's view object stays the same when this changes. */
  expanded: boolean;
  /** Column being edited in this row, if any. */
  editing: string | null;
  /** Columns being dragged, joined; dragged cells are highlighted. */
  dragged: string;
  onToggleRow: (id: RowId) => void;
  onEdit: (rowId: RowId, columnId: string) => void;
  onDone: () => void;
  onToggleExpanded: (id: string) => void;
}

function BodyRowView({
  engine,
  row,
  index,
  start,
  width,
  layout,
  selected,
  expanded,
  editing,
  dragged,
  onToggleRow,
  onEdit,
  onDone,
  onToggleExpanded,
}: BodyRowProps) {
  const id = String(row.id);
  const draggedIds = dragged === '' ? [] : dragged.split(',');
  return (
    <div
      className={cx(s.row, s.line)}
      data-kind={row.kind}
      data-stripe={index % 2 === 1 ? '' : undefined}
      data-selected={selected ? '' : undefined}
      style={{
        transform: `translateY(${start}px)`,
        width,
        height: ROW_HEIGHT,
      }}
    >
      <Lanes
        layout={layout}
        height={ROW_HEIGHT}
        gutter={
          row.kind === 'data' ? (
            <RowCheckbox
              aria-label={`Select row ${id}`}
              checked={selected}
              onChange={() => onToggleRow(row.id)}
            />
          ) : null
        }
        render={(entries) =>
          entries.map(({ column, x }) => (
            <BodyCell
              key={column.id}
              engine={engine}
              row={row}
              column={column}
              info={columnInfo(column.id)}
              x={x}
              first={column.pinned === 'left' && column.regionIndex === 0}
              editing={editing === column.id}
              onEdit={onEdit}
              onDone={onDone}
              onToggle={onToggleExpanded}
              expanded={expanded}
              dragged={draggedIds.includes(column.id)}
            />
          ))
        }
      />
    </div>
  );
}

/**
 * A grid row that re-renders only when what it shows changes. The engine keeps a row's view object
 * while its data, position and depth are unchanged, so scrolling and live updates elsewhere skip
 * every row that is already on screen.
 */
export const BodyRow = memo(BodyRowView, (a, b) => {
  return (
    a.row === b.row &&
    a.index === b.index &&
    a.start === b.start &&
    a.width === b.width &&
    a.layoutKey === b.layoutKey &&
    a.selected === b.selected &&
    a.expanded === b.expanded &&
    a.editing === b.editing &&
    a.dragged === b.dragged &&
    a.engine === b.engine &&
    a.onToggleRow === b.onToggleRow &&
    a.onEdit === b.onEdit &&
    a.onDone === b.onDone &&
    a.onToggleExpanded === b.onToggleExpanded
  );
});
