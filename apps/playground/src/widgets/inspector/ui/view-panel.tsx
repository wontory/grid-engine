import { css } from '#styled-system/css/index.js';

import { infoOf } from '@/entities/trade';
import type { Table, TableState } from '@/entities/trade';
import { Badge, Button, ButtonGrid, Checkbox, Hint, Section, Sections } from '@/shared/ui';

const s = {
  grid: css({
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gap: 'gap.inline',
  }),
};

export interface ViewPanelProps {
  table: Table;
  state: TableState;
}

/** Row grouping and column visibility. */
export function ViewPanel({ table, state }: ViewPanelProps) {
  // In definition order: `getAllLeafColumns` moves grouped columns first, and the checkboxes would
  // jump around as they are clicked.
  const leafColumns = table.getAllFlatColumns().filter((column) => column.columns.length === 0);
  const groupable = leafColumns.filter((column) => infoOf(column.columnDef.meta)?.groupable);
  const visible = leafColumns.filter((column) => state.columnVisibility[column.id] !== false);
  const hidden = leafColumns.length - visible.length;
  const metrics = leafColumns.filter((column) => column.parent?.id === 'metrics');

  return (
    <Sections>
      <Section
        title="Group rows"
        action={
          state.grouping.length > 0 && (
            <Button
              variant="ghost"
              tone="primary"
              size="xs"
              aria-label="Clear grouping"
              onClick={() => table.setGrouping([])}
            >
              Clear
            </Button>
          )
        }
      >
        <div className={s.grid}>
          {groupable.map((column) => {
            const level = state.grouping.indexOf(column.id);
            return (
              <Checkbox
                key={column.id}
                checked={level >= 0}
                onCheckedChange={(checked) =>
                  table.setGrouping(
                    checked
                      ? [...state.grouping, column.id]
                      : state.grouping.filter((id) => id !== column.id),
                  )
                }
              >
                {String(column.columnDef.header)}
                {level >= 0 && state.grouping.length > 1 ? ` · level ${level + 1}` : ''}
              </Checkbox>
            );
          })}
        </div>
        <Hint>Groups nest in the order you pick them.</Hint>
      </Section>
      <Section
        title="Columns"
        action={
          <Badge size="xs" tone={hidden > 0 ? 'info' : 'neutral'}>
            {hidden > 0 ? `${hidden} hidden` : leafColumns.length}
          </Badge>
        }
      >
        <ButtonGrid>
          <Button
            tone="primary"
            disabled={hidden === 0}
            onClick={() => table.setColumnVisibility({})}
          >
            Show all
          </Button>
          <Button
            variant="solid"
            tone="neutral"
            disabled={metrics.every((column) => state.columnVisibility[column.id] === false)}
            onClick={() =>
              table.setColumnVisibility((previous: Record<string, boolean>) => ({
                ...previous,
                ...Object.fromEntries(metrics.map((column) => [column.id, false])),
              }))
            }
          >
            Hide metrics
          </Button>
        </ButtonGrid>
        <div className={s.grid}>
          {leafColumns.map((column) => (
            <Checkbox
              key={column.id}
              checked={state.columnVisibility[column.id] !== false}
              onCheckedChange={(checked) =>
                table.setColumnVisibility((previous: Record<string, boolean>) => ({
                  ...previous,
                  [column.id]: checked,
                }))
              }
            >
              {String(column.columnDef.header)}
            </Checkbox>
          ))}
        </div>
      </Section>
    </Sections>
  );
}
