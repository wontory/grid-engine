import {
  engineCustomFilters,
  engineFunctions,
} from '@grid-engine/adapter-tanstack-table/functions';
import { useEngineTable } from '@grid-engine/adapter-tanstack-table/react';
import { useEngineVersion, useGridEngine } from '@grid-engine/react';
import { useCallback, useMemo, useState } from 'react';

import { css } from '#styled-system/css/index.js';

import {
  applyColumnRules,
  columns,
  createTradeEngine,
  features,
  initialPinning,
  largeOrLoss,
  NO_RULES,
} from '@/entities/trade';
import type { EngineConfig, Features, Rules, Trade, TradeContext } from '@/entities/trade';
import { useLiveUpdates } from '@/features/live-updates';
import { Inspector } from '@/widgets/inspector';
import { StatusBar } from '@/widgets/status-bar';
import { Toolbar } from '@/widgets/toolbar';
import { NO_SELECTION, TradeGrid } from '@/widgets/trade-grid';
import type { Selection } from '@/widgets/trade-grid';

const s = {
  layout: css({ flex: '1', display: 'flex', minHeight: '0' }),
  frame: css({
    flex: '1',
    display: 'flex',
    flexDirection: 'column',
    minHeight: '0',
    minWidth: '0',
    bg: 'bg.raised.default',
  }),
};

// Read by the registered desk sort through `getEngineContext(row)`; sent to the worker once.
const TRADE_CONTEXT: TradeContext = { deskOrder: ['rates', 'fx', 'credit', 'macro', 'equities'] };

export interface TradeWorkspaceProps {
  config: EngineConfig;
  onConfig: (config: EngineConfig) => void;
  tab: string;
  onTab: (tab: string) => void;
}

/** One engine with its table, and the panels that control them. */
export function TradeWorkspace({ config, onConfig, tab, onTab }: TradeWorkspaceProps) {
  const engine = useGridEngine(() => createTradeEngine(config), { destroyOnUnmount: true });
  const [rules, setRules] = useState<Rules>(NO_RULES);
  const tableColumns = useMemo(() => applyColumnRules(columns, rules), [rules]);
  // One opt-in import per capability; the array stays stable unless a rule changes it.
  const extensions = useMemo(
    () => [
      engineFunctions<Trade>({ context: TRADE_CONTEXT }),
      ...(rules.largeOrLoss ? [engineCustomFilters(largeOrLoss)] : []),
    ],
    [rules.largeOrLoss],
  );
  const table = useEngineTable<Features, Trade>(engine, {
    features,
    columns: tableColumns,
    globalFilterFn: 'tradeSearch',
    extensions,
    initialState: { columnPinning: initialPinning },
  });
  const state = table.store.state;

  const [live, setLive] = useState(false);
  useLiveUpdates(engine, live);

  // Selecting every row must not create a million entries, so "all" is a flag with exceptions.
  const [selection, setSelection] = useState<Selection>(NO_SELECTION);
  // The number of selected rows follows the result, which changes without a table state change.
  useEngineVersion(engine);
  const selectedCount = selection.all
    ? engine.access.rows.getRootCount() - selection.ids.size
    : selection.ids.size;
  const clearSelection = useCallback(() => setSelection(NO_SELECTION), []);
  const deleteSelection = useMemo(
    () =>
      selection.all
        ? undefined
        : () => {
            engine.data.delete([...selection.ids]);
            setSelection(NO_SELECTION);
          },
    [engine, selection],
  );

  return (
    <div className={s.layout}>
      <main className={s.frame}>
        <Toolbar
          table={table}
          state={state}
          live={live}
          onLive={setLive}
          selected={selectedCount}
          onClearSelection={clearSelection}
          onDeleteSelection={deleteSelection}
        />
        <TradeGrid
          engine={engine}
          table={table}
          selection={selection}
          selectedCount={selectedCount}
          onSelection={setSelection}
          renderFooter={(rendered, columnCount) => (
            <StatusBar engine={engine} rendered={rendered} columns={columnCount} />
          )}
        />
      </main>
      <Inspector
        engine={engine}
        table={table}
        state={state}
        rules={rules}
        onRules={setRules}
        config={config}
        onConfig={onConfig}
        tab={tab}
        onTab={onTab}
      />
    </div>
  );
}
