import { css } from '#styled-system/css/index.js';

import { initialPinning } from '@/entities/trade';
import type { Table, TableState } from '@/entities/trade';
import { memoIgnoringTable } from '@/shared/lib';
import { Badge, Button, Icon, Separator, TextInput } from '@/shared/ui';

const s = {
  toolbar: css({
    display: 'flex',
    alignItems: 'center',
    gap: 'gap.distinct',
    minHeight: 'control.xl',
    minWidth: '0',
    paddingInline: 'padding.surface',
    borderBlockEndWidth: 'divider',
    borderBlockEndStyle: 'solid',
    borderBlockEndColor: 'border.neutral.muted',
    bg: 'bg.raised.default',
    whiteSpace: 'nowrap',
    flexShrink: '0',
    overflowX: 'auto',
    '& > *': { flexShrink: '0' },
  }),
  search: css({ width: '[280px]', flex: 'none' }),
  spacer: css({ flex: '1' }),
};

interface ToolbarProps {
  table: Table;
  state: TableState;
  live: boolean;
  onLive: (live: boolean) => void;
  selected: number;
  onClearSelection: () => void;
  /** Absent when the selected rows cannot be listed ("select all"). */
  onDeleteSelection: (() => void) | undefined;
}

function ToolbarView(props: ToolbarProps) {
  const { table, state } = props;
  const hidden = Object.values(state.columnVisibility).filter((visible) => !visible).length;
  const viewChanged =
    state.sorting.length > 0 ||
    state.columnFilters.length > 0 ||
    state.grouping.length > 0 ||
    (typeof state.globalFilter === 'string' && state.globalFilter !== '') ||
    state.columnOrder.length > 0 ||
    hidden > 0 ||
    Object.keys(state.columnSizing).length > 0;

  return (
    <div className={s.toolbar}>
      <div className={s.search}>
        <TextInput
          size="sm"
          type="search"
          placeholder="Search symbol, desk, side or trader"
          aria-label="Search"
          value={typeof state.globalFilter === 'string' ? state.globalFilter : ''}
          onChange={(event) => table.setGlobalFilter(event.target.value)}
        />
      </div>
      <Separator orientation="vertical" />
      {props.live ? (
        <Button tone="warning" onClick={() => props.onLive(false)}>
          <Icon name="pause" />
          Pause live updates
        </Button>
      ) : (
        <Button variant="solid" tone="primary" onClick={() => props.onLive(true)}>
          <Icon name="play" />
          Start live updates
        </Button>
      )}
      <span className={s.spacer} />
      {props.selected > 0 && (
        <>
          <Badge tone="info" size="sm">
            {props.selected.toLocaleString()} selected
          </Badge>
          <Button variant="ghost" tone="primary" onClick={props.onClearSelection}>
            Clear selection
          </Button>
          {props.onDeleteSelection && (
            <Button tone="danger" onClick={props.onDeleteSelection}>
              <Icon name="remove" />
              Delete
            </Button>
          )}
        </>
      )}
      <Button
        tone="primary"
        disabled={!viewChanged}
        onClick={() => {
          table.setGlobalFilter('');
          table.setColumnFilters([]);
          table.setSorting([]);
          table.setGrouping([]);
          table.setColumnOrder([]);
          table.setColumnVisibility({});
          table.setColumnSizing({});
          table.setColumnPinning(initialPinning);
        }}
      >
        Reset view
      </Button>
    </div>
  );
}

export const Toolbar = memoIgnoringTable(ToolbarView);
