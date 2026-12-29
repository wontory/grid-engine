import type { GridEngine } from '@grid-engine/core';
import { useEngineQueryState, useEngineVersion } from '@grid-engine/react';
import { memo } from 'react';
import type { ReactNode } from 'react';

import { css } from '#styled-system/css/index.js';

import type { EngineConfig, Trade } from '@/entities/trade';
import { Badge, Hint, Section, Sections, Switch } from '@/shared/ui';

const s = {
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
    // Values never wrap; long names wrap instead.
    '& td:last-child': {
      textAlign: 'end',
      textStyle: 'code',
      color: 'fg.neutral.default',
      whiteSpace: 'nowrap',
      paddingInlineStart: 'gap.related',
    },
  }),
};

export interface EnginePanelProps {
  engine: GridEngine<Trade>;
  config: EngineConfig;
  onConfig: (config: EngineConfig) => void;
}

/** Where queries run, and what they cost. */
export function EnginePanel({ engine, config, onConfig }: EnginePanelProps) {
  return (
    <Sections>
      <Section
        title="Execution"
        action={
          <Badge size="xs" tone={config.worker ? 'success' : 'warning'}>
            {config.worker ? 'worker' : 'main thread'}
          </Badge>
        }
      >
        <Switch
          checked={config.worker}
          onCheckedChange={(worker) => onConfig({ ...config, worker })}
        >
          Web Worker
        </Switch>
        <Hint>Filters, sorts and groups off the main thread. Switching restarts the grid.</Hint>
      </Section>
      <Section title="Performance">
        <Stats engine={engine} />
      </Section>
    </Sections>
  );
}

/** Chromium's non-standard `performance.memory`, when available. */
function usedHeapMb(): number | undefined {
  if (!('memory' in performance)) return undefined;
  const { memory } = performance;
  if (typeof memory !== 'object' || memory === null || !('usedJSHeapSize' in memory))
    return undefined;
  return typeof memory.usedJSHeapSize === 'number'
    ? Math.round(memory.usedJSHeapSize / 1_048_576)
    : undefined;
}

interface StatsProps {
  engine: GridEngine<Trade>;
}

/** Live numbers of the engine: the last query, the cache, the worker and data changes. */
function StatsView({ engine }: StatsProps) {
  useEngineVersion(engine);
  const query = useEngineQueryState(engine);
  const { queries, cache, mutations, worker } = engine.getMetrics();
  const heap = usedHeapMb();
  const rows: [string, ReactNode][] = [
    ['Last query', `${queries.lastTimings.total.toFixed(1)} ms`],
    ['Ran on', query.location === 'worker' ? 'worker' : 'main thread'],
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
}

const Stats = memo(StatsView);
