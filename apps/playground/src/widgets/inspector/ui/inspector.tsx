import type { GridEngine } from '@grid-engine/core';
import { useEngineQueryState, useEngineVersion } from '@grid-engine/react';
import { Fragment, memo } from 'react';
import type { ReactNode } from 'react';

import { css } from '#styled-system/css/index.js';

import { infoOf } from '@/entities/trade';
import type { EngineConfig, Rules, Table, TableState, Trade } from '@/entities/trade';
import { memoIgnoringTable } from '@/shared/lib';
import { Badge, Button, Checkbox, Hint, Section, Separator, Switch, Tabs } from '@/shared/ui';

const s = {
  side: css({
    display: 'flex',
    flexDirection: 'column',
    flex: '[0 0 360px]',
    minHeight: '0',
    borderInlineStartWidth: 'divider',
    borderInlineStartStyle: 'solid',
    borderInlineStartColor: 'border.neutral.muted',
    bg: 'bg.raised.default',
  }),
  tabs: css({ flex: '1' }),
  list: css({ display: 'flex', flexDirection: 'column', gap: 'gap.inline' }),
  grid: css({
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gap: 'gap.inline',
  }),
  table: css({
    width: 'fill',
    borderCollapse: 'collapse',
    textStyle: 'body.m',
    fontVariantNumeric: 'tabular-nums',
    '& td': {
      paddingBlock: 'padding.compact',
      borderBlockEndWidth: 'divider',
      borderBlockEndStyle: 'solid',
      borderBlockEndColor: 'border.neutral.muted',
      color: 'fg.neutral.muted',
    },
    '& td:last-child': {
      textAlign: 'end',
      textStyle: 'code',
      color: 'fg.neutral.default',
      whiteSpace: 'nowrap',
      paddingInlineStart: 'gap.related',
    },
  }),
};

/** Sections of one tab, divided by rules. */
function stack(nodes: Record<string, ReactNode>) {
  return Object.entries(nodes).map(([key, node], index) => (
    <Fragment key={key}>
      {index > 0 && <Separator />}
      {node}
    </Fragment>
  ));
}

interface InspectorProps {
  engine: GridEngine<Trade>;
  table: Table;
  state: TableState;
  rules: Rules;
  onRules: (rules: Rules) => void;
  config: EngineConfig;
  onConfig: (config: EngineConfig) => void;
  tab: string;
  onTab: (tab: string) => void;
}

function InspectorView(props: InspectorProps) {
  const { table, state, rules, config } = props;
  // In definition order: `getAllLeafColumns` moves grouped columns first, and the checkboxes would
  // jump around as they are clicked.
  const leafColumns = table.getAllFlatColumns().filter((column) => column.columns.length === 0);
  const groupable = leafColumns.filter((column) => infoOf(column.columnDef.meta)?.groupable);
  const visible = leafColumns.filter((column) => state.columnVisibility[column.id] !== false);
  const hidden = leafColumns.length - visible.length;
  const metrics = leafColumns.filter((column) => column.parent?.id === 'metrics');
  const activeRules = Object.values(rules).filter(Boolean).length;

  const view = stack({
    group: (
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
    ),
    columns: (
      <Section
        title="Columns"
        action={
          <Badge size="xs" tone={hidden > 0 ? 'info' : 'neutral'}>
            {hidden > 0 ? `${hidden} hidden` : leafColumns.length}
          </Badge>
        }
      >
        <div className={s.grid}>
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
              table.setColumnVisibility((old: Record<string, boolean>) => ({
                ...old,
                ...Object.fromEntries(metrics.map((column) => [column.id, false])),
              }))
            }
          >
            Hide metrics
          </Button>
        </div>
        <div className={s.grid}>
          {leafColumns.map((column) => (
            <Checkbox
              key={column.id}
              checked={state.columnVisibility[column.id] !== false}
              onCheckedChange={(checked) =>
                table.setColumnVisibility((old: Record<string, boolean>) => ({
                  ...old,
                  [column.id]: checked,
                }))
              }
            >
              {String(column.columnDef.header)}
            </Checkbox>
          ))}
        </div>
      </Section>
    ),
  });

  const rulesTab = (
    <Section
      title="Engine rules"
      action={
        activeRules > 0 && (
          <Badge size="xs" tone="info">
            {activeRules} on
          </Badge>
        )
      }
    >
      <div className={s.list}>
        <Checkbox
          checked={rules.largeOrLoss}
          onCheckedChange={(checked) => props.onRules({ ...rules, largeOrLoss: checked })}
        >
          Large or loss{' '}
          <Badge size="xs" tone="warning">
            main thread
          </Badge>
        </Checkbox>
        <Hint>Qty ≥ 4,500 or PnL ≤ −9,000. A closure, which cannot be sent to a worker.</Hint>
        <Checkbox
          checked={rules.oddLotsLast}
          onCheckedChange={(checked) => props.onRules({ ...rules, oddLotsLast: checked })}
        >
          Odd lots last{' '}
          <Badge size="xs" tone="success">
            worker
          </Badge>
        </Checkbox>
        <Hint>When sorting Qty. A registered function, which the worker calls by name.</Hint>
        <Checkbox
          checked={rules.inlineTrader}
          onCheckedChange={(checked) => props.onRules({ ...rules, inlineTrader: checked })}
        >
          Trader starts with{' '}
          <Badge size="xs" tone="warning">
            main thread
          </Badge>
        </Checkbox>
        <Hint>An inline filter for the Trader column.</Hint>
      </div>
    </Section>
  );

  const engineTab = stack({
    execution: (
      <Section
        title="Execution"
        action={
          <Badge size="xs" tone={config.worker ? 'success' : 'warning'}>
            {config.worker ? 'worker' : 'main thread'}
          </Badge>
        }
      >
        <Switch
          size="sm"
          checked={config.worker}
          onCheckedChange={(worker) => props.onConfig({ ...config, worker })}
        >
          Web Worker
        </Switch>
        <Hint>Filters, sorts and groups off the main thread. Switching restarts the grid.</Hint>
      </Section>
    ),
    performance: (
      <Section title="Performance">
        <Stats engine={props.engine} />
      </Section>
    ),
  });

  return (
    <aside className={s.side}>
      <Tabs
        className={s.tabs}
        label="Inspector"
        value={props.tab}
        onValueChange={props.onTab}
        items={[
          { value: 'view', label: 'View', content: view },
          { value: 'rules', label: 'Rules', content: rulesTab },
          { value: 'engine', label: 'Engine', content: engineTab },
        ]}
      />
    </aside>
  );
}

export const Inspector = memoIgnoringTable(InspectorView);

/** Chromium's non-standard `performance.memory`, when available. */
function usedHeapMb(): number | undefined {
  if (!('memory' in performance)) return undefined;
  const { memory } = performance;
  if (typeof memory !== 'object' || memory === null || !('usedJSHeapSize' in memory))
    return undefined;
  return typeof memory.usedJSHeapSize === 'number'
    ? Math.round(memory.usedJSHeapSize / 1048576)
    : undefined;
}

const Stats = memo(function Stats({ engine }: { engine: GridEngine<Trade> }) {
  useEngineVersion(engine);
  const query = useEngineQueryState(engine);
  const { queries, cache, mutations, worker } = engine.getMetrics();
  const heap = usedHeapMb();
  const rows: [string, ReactNode][] = [
    ['Last query', `${queries.lastTimings.total.toFixed(1)} ms`],
    ['Ran on', query.location ?? 'main'],
    ['Strategy', queries.lastStrategy],
    ['Queries (full / incremental)', `${queries.full} / ${queries.incremental}`],
    ['Cache (hits / misses)', `${queries.cacheHits} / ${queries.cacheMisses}`],
    ['Cached results', cache.entries],
    ['Worker requests', worker.requests],
    ['Worker latency', `${worker.lastLatencyMs.toFixed(1)} ms`],
    ['Rows changed', mutations.rows.toLocaleString()],
    ['Last commit', `${mutations.lastCommitMs.toFixed(2)} ms`],
  ];
  if (heap !== undefined) rows.push(['JS heap', `${heap} MB`]);
  return (
    <table className={s.table}>
      <tbody>
        {rows.map(([name, value]) => (
          <tr key={name}>
            <td>{name}</td>
            <td>{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
});
