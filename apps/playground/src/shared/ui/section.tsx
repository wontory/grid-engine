import { Children, Fragment, isValidElement } from 'react';
import type { ReactNode } from 'react';

import { css, cx } from '#styled-system/css/index.js';

import { Separator } from './separator';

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

export interface SectionsProps {
  children: ReactNode;
}

/** Sections of one side panel tab, divided by rules. Empty children leave no rule behind. */
export function Sections({ children }: SectionsProps) {
  return Children.toArray(children).map((child, i) => (
    <Fragment key={isValidElement(child) ? child.key : i}>
      {i > 0 && <Separator />}
      {child}
    </Fragment>
  ));
}

export interface HintProps {
  children: ReactNode;
}

/** Secondary text under a control. */
export function Hint({ children }: HintProps) {
  return <p className={s.hint}>{children}</p>;
}

export interface ButtonGridProps {
  columns?: 2 | 3;
  children: ReactNode;
}

/** Buttons in equal columns. */
export function ButtonGrid({ columns = 2, children }: ButtonGridProps) {
  return <div className={columns === 3 ? s.grid3 : s.grid}>{children}</div>;
}
