import type { ReactNode } from 'react';

import { css, cx } from '#styled-system/css/index.js';

const s = {
  root: css({ display: 'flex', flexDirection: 'column', gap: 'gap.related' }),
  header: css({
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 'gap.related',
    minHeight: 'control.xs',
  }),
  title: css({ margin: 'padding.none', textStyle: 'title.s', color: 'fg.neutral.default' }),
  hint: css({ margin: 'padding.none', textStyle: 'body.s', color: 'fg.neutral.subtle' }),
  grid: css({
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gap: 'padding.compact',
  }),
  grid3: css({
    display: 'grid',
    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
    gap: 'padding.compact',
  }),
};

export interface SectionProps {
  title: ReactNode;
  /** Sits at the end of the title row (a reset link, a count). */
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** A titled group in the side panel. */
export function Section({ title, action, children, className }: SectionProps) {
  return (
    <section className={cx(s.root, className)}>
      <header className={s.header}>
        <h2 className={s.title}>{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}

/** Secondary text under a control. */
export function Hint({ children }: { children: ReactNode }) {
  return <p className={cx('hint', s.hint)}>{children}</p>;
}

/** Buttons in equal columns. */
export function ButtonGrid({ columns = 2, children }: { columns?: 2 | 3; children: ReactNode }) {
  return <div className={columns === 3 ? s.grid3 : s.grid}>{children}</div>;
}
