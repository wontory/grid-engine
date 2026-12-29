import type { GridEngine } from '@grid-engine/core';

import { css } from '#styled-system/css/index.js';

import type { EngineConfig, Rules, Table, TableState, Trade } from '@/entities/trade';
import { memoIgnoringTable } from '@/shared/lib';
import { Tabs } from '@/shared/ui';

import { EnginePanel } from './engine-panel';
import { RulesPanel } from './rules-panel';
import { ViewPanel } from './view-panel';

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
};

export interface InspectorProps {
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

/** The side panel: the view, the custom rules and the engine, one tab each. */
function InspectorView({
  engine,
  table,
  state,
  rules,
  onRules,
  config,
  onConfig,
  tab,
  onTab,
}: InspectorProps) {
  return (
    <aside className={s.side}>
      <Tabs
        className={s.tabs}
        label="Inspector"
        value={tab}
        onValueChange={onTab}
        items={[
          { value: 'view', label: 'View', content: <ViewPanel table={table} state={state} /> },
          {
            value: 'rules',
            label: 'Rules',
            content: <RulesPanel rules={rules} onRules={onRules} />,
          },
          {
            value: 'engine',
            label: 'Engine',
            content: <EnginePanel engine={engine} config={config} onConfig={onConfig} />,
          },
        ]}
      />
    </aside>
  );
}

export const Inspector = memoIgnoringTable(InspectorView);
