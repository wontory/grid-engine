import type { ColumnView, GridEngine, RowId, RowView } from '@grid-engine/core';
import { memo } from 'react';
import type { CSSProperties } from 'react';

import { css, cx } from '#styled-system/css/index.js';

import { isNumericField } from '@/entities/trade';
import type { ColumnInfo, Trade } from '@/entities/trade';
import { Badge, Icon, TextInput } from '@/shared/ui';

import { shared } from './styles';

const s = {
  numeric: css({ justifyContent: 'flex-end' }),
  dragged: css({ bg: 'bg.primary.subtle', opacity: '0.6' }),
  muted: css({ color: 'fg.neutral.muted' }),
  editable: css({ cursor: 'text' }),
  gain: css({ color: 'fg.success.default' }),
  loss: css({ color: 'fg.error.default' }),
  groupToggle: css({
    display: 'flex',
    alignItems: 'center',
    gap: 'gap.related',
    width: 'full',
    height: 'full',
    padding: 'padding.none',
    border: 'none',
    bg: 'transparent',
    color: 'inherit',
    font: 'inherit',
    whiteSpace: 'nowrap',
    cursor: 'pointer',
  }),
  chevron: css({
    display: 'inline-flex',
    '& svg': {
      width: 'icon.xs',
      height: 'icon.xs',
      transitionProperty: 'transform',
      transitionDuration: 'fast',
    },
    '&[data-open] svg': { transform: 'rotate(90deg)' },
  }),
};

const numberFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

function format(value: unknown): string {
  if (typeof value === 'number') return numberFormat.format(value);
  return value === undefined || value === null ? '' : String(value);
}

/** Color of a gain or a loss, for columns that tell them apart. */
const signClass = (info: ColumnInfo | undefined, value: unknown) =>
  info?.signed && typeof value === 'number' && value !== 0 && (value > 0 ? s.gain : s.loss);

interface BodyCellProps {
  engine: GridEngine<Trade>;
  row: RowView<Trade>;
  column: ColumnView<Trade>;
  info: ColumnInfo | undefined;
  x: number;
  first: boolean;
  editing: boolean;
  onEdit: (rowId: RowId, columnId: string) => void;
  onDone: () => void;
  onToggle: (id: string) => void;
  expanded: boolean;
  dragged: boolean;
}

function BodyCellView(props: BodyCellProps) {
  const { row, column, info } = props;
  const style: CSSProperties = { left: props.x, width: column.size };
  const className = cx(shared.cell, info?.numeric && s.numeric, props.dragged && s.dragged);

  if (row.kind === 'placeholder') return <div className={className} style={style} />;

  if (row.kind === 'group') {
    if (props.first) {
      return (
        <div className={shared.cell} style={{ ...style, paddingInlineStart: 8 + row.depth * 16 }}>
          <button
            type="button"
            className={s.groupToggle}
            aria-expanded={props.expanded}
            onClick={() => props.onToggle(String(row.id))}
          >
            <span className={s.chevron} data-open={props.expanded ? '' : undefined}>
              <Icon name="chevronRight" />
            </span>
            <span>{String(row.groupingValue)}</span>
            <Badge size="xs">{row.leafCount.toLocaleString()}</Badge>
          </button>
        </div>
      );
    }
    const value = column.id === row.groupingColumnId ? undefined : row.getValue(column.id);
    return (
      <div className={cx(className, signClass(info, value) || s.muted)} style={style}>
        {format(value)}
      </div>
    );
  }

  const value = row.getValue(column.id);
  if (props.editing) {
    return (
      <div className={cx(shared.cell, shared.filter)} style={style}>
        <TextInput
          size="xs"
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- opened by double-clicking the cell to type in it
          autoFocus
          aria-label={`Edit ${column.id}`}
          defaultValue={String(value ?? '')}
          onBlur={props.onDone}
          onKeyDown={(event) => {
            if (event.key === 'Escape') props.onDone();
            if (event.key !== 'Enter') return;
            const text = event.currentTarget.value;
            if (isNumericField(column.id)) {
              const next = Number(text);
              if (!Number.isNaN(next)) props.engine.data.setField(row.id, column.id, next);
            } else if (column.id === 'trader') {
              props.engine.data.setField(row.id, 'trader', text);
            }
            props.onDone();
          }}
        />
      </div>
    );
  }
  return (
    <div
      className={cx(className, info?.editable && s.editable, signClass(info, value))}
      style={props.first ? { ...style, paddingInlineStart: 8 + row.depth * 16 } : style}
      onDoubleClick={info?.editable ? () => props.onEdit(row.id, column.id) : undefined}
    >
      {info?.tones ? (
        <Badge size="xs" tone={info.tones[String(value)] ?? 'neutral'}>
          {format(value)}
        </Badge>
      ) : (
        format(value)
      )}
    </div>
  );
}

/**
 * Whether two renders of a cell would show the same thing. A row's view object changes whenever
 * any of its fields does, so data cells compare their own value instead: a live update to one
 * field re-renders one cell, not the whole row.
 */
function sameContent(a: BodyCellProps, b: BodyCellProps): boolean {
  if (a.row === b.row) return true;
  const x = a.row;
  const y = b.row;
  return (
    x.kind === 'data' &&
    y.kind === 'data' &&
    x.id === y.id &&
    x.depth === y.depth &&
    Object.is(x.getValue(a.column.id), y.getValue(b.column.id))
  );
}

export const BodyCell = memo(BodyCellView, (a, b) => {
  return (
    a.column.id === b.column.id &&
    a.column.size === b.column.size &&
    a.x === b.x &&
    a.first === b.first &&
    a.editing === b.editing &&
    a.expanded === b.expanded &&
    a.dragged === b.dragged &&
    a.info === b.info &&
    a.engine === b.engine &&
    a.onEdit === b.onEdit &&
    a.onDone === b.onDone &&
    a.onToggle === b.onToggle &&
    sameContent(a, b)
  );
});
