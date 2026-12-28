import type { ColumnView } from '@grid-engine/core';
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

interface FilterCellProps {
  table: Table;
  state: TableState;
  column: ColumnView<Trade>;
  x: number;
}

function FilterCellView(props: FilterCellProps) {
  const { table, state, column } = props;
  const label = String(table.getColumn(column.id)?.columnDef.header ?? column.id);
  const info = infoOf(table.getColumn(column.id)?.columnDef.meta);
  const current = state.columnFilters.find((filter) => filter.id === column.id)?.value;
  const set = (value: unknown) =>
    table.setColumnFilters((old: { id: string; value: unknown }[]) => {
      const rest = old.filter((filter) => filter.id !== column.id);
      const empty =
        value === undefined ||
        value === '' ||
        (Array.isArray(value) && value.every((part) => part === null));
      return empty ? rest : [...rest, { id: column.id, value }];
    });
  const style: CSSProperties = { left: props.x, width: column.size };
  const className = cx(shared.cell, shared.filter);

  if (info?.filter === 'enum' && info.options) {
    const { options } = info;
    return (
      <div className={className} style={style} data-col={column.id}>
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
      <div className={className} style={style} data-col={column.id}>
        <TextInput
          size="xs"
          placeholder="Min"
          aria-label={`${label} minimum`}
          defaultValue={min === null ? '' : String(min)}
          onChange={(event) => set([parseBound(event.target.value), max])}
        />
        <TextInput
          size="xs"
          placeholder="Max"
          aria-label={`${label} maximum`}
          defaultValue={max === null ? '' : String(max)}
          onChange={(event) => set([min, parseBound(event.target.value)])}
        />
      </div>
    );
  }
  return (
    <div className={className} style={style} data-col={column.id}>
      <TextInput
        size="xs"
        placeholder="Contains…"
        aria-label={`Filter ${label}`}
        defaultValue={typeof current === 'string' ? current : ''}
        onChange={(event) => set(event.target.value)}
      />
    </div>
  );
}

export const FilterCell = memoIgnoringTable(FilterCellView);
