import type { ReactNode } from 'react';

import { css } from '#styled-system/css/index.js';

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

export interface StatTableProps {
  /** Name and value of each row. */
  rows: readonly (readonly [string, ReactNode])[];
}

/** A two-column table of names and live values. */
export function StatTable({ rows }: StatTableProps) {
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
