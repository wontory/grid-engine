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

/** Sections of one side panel tab, divided by rules. Empty children leave no rule behind. */
export function Sections({ children }: { children: ReactNode }) {
  return Children.toArray(children).map((child, i) => (
    <Fragment key={isValidElement(child) ? child.key : i}>
      {i > 0 && <Separator />}
      {child}
    </Fragment>
  ));
}

/** Secondary text under a control. */
export function Hint({ children }: { children: ReactNode }) {
  return <p className={s.hint}>{children}</p>;
}
