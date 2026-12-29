import { css } from '#styled-system/css/index.js';

import type { Rules } from '@/entities/trade';
import { Badge, Checkbox, Hint, Section } from '@/shared/ui';

const s = {
  list: css({ display: 'flex', flexDirection: 'column', gap: 'gap.inline' }),
};

export interface RulesPanelProps {
  rules: Rules;
  onRules: (rules: Rules) => void;
}

/** Custom filters and sorts to switch on, each with the thread it runs on. */
export function RulesPanel({ rules, onRules }: RulesPanelProps) {
  const activeRules = Object.values(rules).filter(Boolean).length;
  return (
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
          onCheckedChange={(checked) => onRules({ ...rules, largeOrLoss: checked })}
        >
          Large or loss{' '}
          <Badge size="xs" tone="warning">
            main thread
          </Badge>
        </Checkbox>
        <Hint>Qty ≥ 4,500 or PnL ≤ −9,000. A closure, which cannot be sent to a worker.</Hint>
        <Checkbox
          checked={rules.oddLotsLast}
          onCheckedChange={(checked) => onRules({ ...rules, oddLotsLast: checked })}
        >
          Odd lots last{' '}
          <Badge size="xs" tone="success">
            worker
          </Badge>
        </Checkbox>
        <Hint>When sorting Qty. A registered function, which the worker calls by name.</Hint>
        <Checkbox
          checked={rules.inlineTrader}
          onCheckedChange={(checked) => onRules({ ...rules, inlineTrader: checked })}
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
}
