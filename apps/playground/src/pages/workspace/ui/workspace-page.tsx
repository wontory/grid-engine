import { useState } from 'react';

import { css } from '#styled-system/css/index.js';

import type { EngineConfig } from '@/entities/trade';
import { Button, Icon, Logo, Select, Separator, Tooltip } from '@/shared/ui';
import type { Theme } from '@/shared/ui';

import { TradeWorkspace } from './trade-workspace';

const SIZES = ['10000', '200000', '1000000'].map(
  (rows) => [rows, `${Number(rows).toLocaleString()} rows`] as const,
);

const s = {
  app: css({
    display: 'flex',
    flexDirection: 'column',
    height: 'fill',
    bg: 'bg.canvas.default',
    color: 'fg.neutral.default',
    textStyle: 'body.m',
  }),
  header: css({
    display: 'flex',
    alignItems: 'center',
    gap: 'gap.distinct',
    minHeight: 'control.xl',
    paddingInlineStart: 'padding.surface',
    paddingInlineEnd: 'padding.control',
    paddingBlock: 'padding.compact',
    borderBlockEndWidth: 'divider',
    borderBlockEndStyle: 'solid',
    borderBlockEndColor: 'border.neutral.muted',
    bg: 'bg.raised.default',
  }),
  title: css({
    display: 'flex',
    alignItems: 'baseline',
    gap: 'gap.inline',
    margin: 'padding.none',
    textStyle: 'title.s',
    whiteSpace: 'nowrap',
  }),
  subtitle: css({ textStyle: 'body.s', color: 'fg.neutral.subtle' }),
  source: css({ flex: '[0 0 200px]' }),
  detail: css({
    minWidth: '0',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    textStyle: 'body.s',
    color: 'fg.neutral.subtle',
  }),
  spacer: css({ flex: '1' }),
};

export interface WorkspacePageProps {
  theme: Theme;
  onTheme: (theme: Theme) => void;
}

/** The top bar with the data size and the theme, over a workspace rebuilt for every engine setup. */
export function WorkspacePage({ theme, onTheme }: WorkspacePageProps) {
  const [config, setConfig] = useState<EngineConfig>({ rows: 200_000, worker: true });
  const [tab, setTab] = useState('view');
  const nextTheme = theme === 'light' ? 'dark' : 'light';
  const themeLabel = nextTheme === 'light' ? 'Light theme' : 'Dark theme';
  return (
    <div className={s.app}>
      <header className={s.header}>
        <h1 className={s.title}>
          <Logo />
          Grid Engine <span className={s.subtitle}>Playground</span>
        </h1>
        <Separator orientation="vertical" />
        <div className={s.source}>
          <Select
            label="Rows"
            items={SIZES}
            value={String(config.rows)}
            onValueChange={(value) => setConfig({ ...config, rows: Number(value) })}
          />
        </div>
        <span className={s.detail}>TanStack Table v9 · TanStack Virtual</span>
        <span className={s.spacer} />
        <Tooltip placement="bottom" content={themeLabel}>
          {(trigger) => (
            <Button
              {...trigger}
              variant="ghost"
              aria-label={themeLabel}
              onClick={() => onTheme(nextTheme)}
            >
              <Icon name={theme === 'dark' ? 'dark' : 'light'} />
            </Button>
          )}
        </Tooltip>
      </header>
      <TradeWorkspace
        key={`${config.rows}:${config.worker}`}
        config={config}
        onConfig={setConfig}
        tab={tab}
        onTab={setTab}
      />
    </div>
  );
}
