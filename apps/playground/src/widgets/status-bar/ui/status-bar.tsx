import type { GridEngine } from '@grid-engine/core';
import { useEngineQueryState, useEngineVersion } from '@grid-engine/react';
import { memo } from 'react';

import { css } from '#styled-system/css/index.js';

import type { Trade } from '@/entities/trade';
import { Badge, Separator } from '@/shared/ui';

const s = {
  status: css({
    display: 'flex',
    alignItems: 'center',
    gap: 'gap.related',
    minHeight: 'control.lg',
    paddingInline: 'padding.surface',
    paddingBlock: 'padding.compact',
    borderBlockStartWidth: 'divider',
    borderBlockStartStyle: 'solid',
    borderBlockStartColor: 'border.neutral.muted',
    bg: 'bg.raised.default',
    color: 'fg.neutral.muted',
    textStyle: 'body.s',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
  }),
  mono: css({ textStyle: 'code', fontVariantNumeric: 'tabular-nums' }),
  hint: css({ marginInlineStart: 'auto', color: 'fg.neutral.subtle' }),
};

export interface StatusBarProps {
  engine: GridEngine<Trade>;
  /** Rows on screen, including the overscan. */
  rendered: number;
  columns: number;
}

/** Bottom bar: matching and rendered rows, the time of the last query and where it ran. */
function StatusBarView({ engine, rendered, columns }: StatusBarProps) {
  useEngineVersion(engine);
  const query = useEngineQueryState(engine);
  const running = query.status === 'running';
  const location = query.location === 'worker' ? 'worker' : 'main thread';
  return (
    <footer className={s.status}>
      <span className={s.mono}>
        {engine.access.rows.getRootCount().toLocaleString()} / {engine.data.size.toLocaleString()}{' '}
        rows
      </span>
      <Separator orientation="vertical" />
      <span className={s.mono}>
        {rendered} × {columns} rendered
      </span>
      <Separator orientation="vertical" />
      <span className={s.mono}>{engine.getMetrics().queries.lastTimings.total.toFixed(1)} ms</span>
      <Badge size="xs" tone={running ? 'warning' : location === 'worker' ? 'success' : 'neutral'}>
        {running ? `running on ${location}` : location}
      </Badge>
      <span className={s.hint}>Double-click a value to edit</span>
    </footer>
  );
}

export const StatusBar = memo(StatusBarView);
