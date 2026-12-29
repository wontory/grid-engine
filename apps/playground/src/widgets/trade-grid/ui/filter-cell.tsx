import type { ColumnView } from '@grid-engine/core';
import { useState } from 'react';
import type { CSSProperties } from 'react';

import { css, cx } from '#styled-system/css/index.js';

import { infoOf } from '@/entities/trade';
import type { Table, TableState, Trade } from '@/entities/trade';
import { memoIgnoringTable } from '@/shared/lib';
import { Select, TextInput } from '@/shared/ui';

import { shared } from './styles';

const s = {
  filterControl: css({ flex: '1', minWidth: '0' }),
};

const enumOptions = new Map<string, (readonly [value: string, label: string])[]>();
function enumOptionsOf(options: readonly string[]) {
  const key = options.join('|');
  let list = enumOptions.get(key);
  if (!list) {
    list = [['', 'All'], ...options.map((option) => [option, option] as const)];
    enumOptions.set(key, list);
  }
  return list;
}

type Range = [min: number | null, max: number | null];

function isRange(value: unknown): value is Range {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    value.every((bound) => bound === null || typeof bound === 'number')
  );
}

function parseBound(text: string): number | null {
  return text.trim() === '' || Number.isNaN(Number(text)) ? null : Number(text);
}

interface BoundInputProps {
  label: string;
  placeholder: string;
  /** `null` leaves this end of the range open. */
  bound: number | null;
  onBound: (bound: number | null) => void;
}

/**
 * One end of a numeric range. The typed text is kept while it means the current bound, so input on
 * the way to a number ("-", "1.") stays; a bound changed elsewhere replaces it.
 */
function BoundInput({ label, placeholder, bound, onBound }: BoundInputProps) {
  const [draft, setDraft] = useState('');
  const boundText = bound === null ? '' : String(bound);
  return (
    <TextInput
      size="xs"
      placeholder={placeholder}
      aria-label={label}
      value={parseBound(draft) === bound ? draft : boundText}
      onChange={(event) => {
        setDraft(event.target.value);
        onBound(parseBound(event.target.value));
      }}
      // Text that never became a number would outlive a reset of the filters.
      onBlur={() => {
        if (parseBound(draft) === null) setDraft('');
      }}
    />
  );
}

export interface FilterCellProps {
  table: Table;
  state: TableState;
  column: ColumnView<Trade>;
  x: number;
}

/** The filter of one column: a list of values, a numeric range or free text. */
function FilterCellView({ table, state, column, x }: FilterCellProps) {
  const label = String(table.getColumn(column.id)?.columnDef.header ?? column.id);
  const info = infoOf(table.getColumn(column.id)?.columnDef.meta);
  const current = state.columnFilters.find((filter) => filter.id === column.id)?.value;
  const set = (value: unknown) =>
    table.setColumnFilters((previous: { id: string; value: unknown }[]) => {
      const rest = previous.filter((filter) => filter.id !== column.id);
      const empty =
        value === undefined ||
        value === '' ||
        (Array.isArray(value) && value.every((part) => part === null));
      return empty ? rest : [...rest, { id: column.id, value }];
    });
  const style: CSSProperties = { left: x, width: column.size };
  const className = cx(shared.cell, shared.filter);

  if (info?.filter === 'enum' && info.options) {
    const { options } = info;
    return (
      <div className={className} style={style}>
        <div className={s.filterControl}>
          <Select
            size="xs"
            label={`Filter ${label}`}
            items={enumOptionsOf(options)}
            value={typeof current === 'string' ? current : ''}
            onValueChange={(value) => set(value || undefined)}
          />
        </div>
      </div>
    );
  }
  if (info?.filter === 'number') {
    const [min, max] = isRange(current) ? current : [null, null];
    return (
      <div className={className} style={style}>
        <BoundInput
          label={`${label} minimum`}
          placeholder="Min"
          bound={min}
          onBound={(bound) => set([bound, max])}
        />
        <BoundInput
          label={`${label} maximum`}
          placeholder="Max"
          bound={max}
          onBound={(bound) => set([min, bound])}
        />
      </div>
    );
  }
  return (
    <div className={className} style={style}>
      <TextInput
        size="xs"
        placeholder="Contains…"
        aria-label={`Filter ${label}`}
        value={typeof current === 'string' ? current : ''}
        onChange={(event) => set(event.target.value)}
      />
    </div>
  );
}

export const FilterCell = memoIgnoringTable(FilterCellView);
