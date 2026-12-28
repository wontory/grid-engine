import { normalizeProps, useMachine } from '@zag-js/react';
import * as tabs from '@zag-js/tabs';
import { useId } from 'react';
import type { ReactNode } from 'react';

import { css, cx, sva } from '#styled-system/css/index.js';

const tabsRecipe = sva({
  slots: ['root', 'list', 'trigger', 'content', 'indicator'],
  base: {
    root: {
      display: 'flex',
      flexDirection: 'column',
      width: 'fill',
      color: 'fg.neutral.default',
      '&[data-orientation="vertical"]': { flexDirection: 'row', gap: 'gap.distinct' },
    },
    list: {
      position: 'relative',
      display: 'flex',
      alignItems: 'center',
      borderBlockEndWidth: 'divider',
      borderBlockEndStyle: 'solid',
      borderColor: 'border.neutral.muted',
      '&[data-orientation="vertical"]': {
        flexDirection: 'column',
        alignItems: 'stretch',
        gap: 'padding.none',
        borderBlockEndWidth: 'none',
        borderInlineEndWidth: 'divider',
        borderInlineEndStyle: 'solid',
      },
    },
    trigger: {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 'gap.inline',
      minHeight: 'target.minimum',
      minWidth: 'target.minimum',
      paddingInline: 'padding.none',
      rounded: 'control',
      color: 'fg.neutral.subtle',
      outlineColor: 'border.focus.default',
      transitionProperty: 'colors',
      transitionDuration: 'interaction',
      transitionTimingFunction: 'interaction',
      '&[data-orientation="vertical"]': {
        justifyContent: 'flex-start',
        paddingInlineEnd: 'padding.surface',
      },
      '&:not(:disabled, [data-disabled], [data-selected]):hover': { color: 'fg.neutral.muted' },
      _selected: { color: 'fg.primary.default' },
      _focusVisible: {
        outlineStyle: 'solid',
        outlineWidth: 'focus',
        outlineOffset: 'padding.compact',
        outlineColor: 'border.focus.default',
      },
      _disabled: {
        color: 'fg.neutral.disabled',
        cursor: 'not-allowed',
        _highContrast: { color: 'system.grayText' },
      },
    },
    content: {
      color: 'fg.neutral.default',
      _focusVisible: {
        outlineStyle: 'solid',
        outlineWidth: 'focus',
        outlineOffset: 'padding.compact',
        outlineColor: 'border.focus.default',
      },
    },
    indicator: {
      position: 'absolute',
      width: 'var(--width)',
      height: 'var(--height)',
      insetInlineStart: 'var(--left)',
      insetBlockStart: 'var(--top)',
      borderStyle: 'solid',
      borderWidth: 'none',
      borderColor: 'bg.primary.default',
      pointerEvents: 'none',
      '--transition-duration': '{durations.reveal}',
      '--transition-timing-function': '{easings.interaction}',
      '&[data-orientation="horizontal"]': { borderBlockEndWidth: 'emphasis' },
      '&[data-orientation="vertical"]': { borderInlineEndWidth: 'emphasis' },
      _highContrast: { borderColor: 'system.highlight' },
    },
  },
  variants: {
    size: {
      xs: {
        list: { gap: 'gap.related' },
        trigger: {
          '& > svg': { width: 'icon.xs', height: 'icon.xs' },
          minHeight: 'control.xs',
          textStyle: 'body.s',
        },
        content: { paddingBlock: 'padding.compact', textStyle: 'detail' },
      },
      sm: {
        list: { gap: 'gap.distinct' },
        trigger: {
          '& > svg': { width: 'icon.sm', height: 'icon.sm' },
          minHeight: 'control.sm',
          paddingBlock: 'padding.compact',
          textStyle: 'detail',
        },
        content: { paddingBlock: 'padding.control', textStyle: 'detail' },
      },
      md: {
        list: { gap: 'rhythm.normal' },
        trigger: {
          '& > svg': { width: 'icon.sm', height: 'icon.sm' },
          minHeight: 'control.md',
          paddingBlock: 'padding.control',
          textStyle: 'body.m',
        },
        content: { paddingBlock: 'padding.surface', textStyle: 'body.m' },
      },
      lg: {
        list: { gap: 'rhythm.normal' },
        trigger: {
          '& > svg': { width: 'icon.md', height: 'icon.md' },
          minHeight: 'control.lg',
          paddingBlock: 'padding.control',
          textStyle: 'title.s',
        },
        content: { paddingBlock: 'padding.surface', textStyle: 'body.m' },
      },
      xl: {
        list: { gap: 'gap.section' },
        trigger: {
          '& > svg': { width: 'icon.lg', height: 'icon.lg' },
          minHeight: 'control.xl',
          paddingBlock: 'padding.overlay',
          textStyle: 'title.m',
        },
        content: { paddingBlock: 'rhythm.normal', textStyle: 'title.s' },
      },
    },
  },
  defaultVariants: { size: 'md' },
});

// Layout only: the tabs fill the side panel and each panel scrolls on its own.
const layout = {
  root: css({ minHeight: '0' }),
  list: css({ flexShrink: 0, paddingInline: 'padding.surface' }),
  content: css({
    flex: '1',
    minHeight: '0',
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
    gap: 'gap.distinct',
    paddingInline: 'padding.surface',
    '&[hidden]': { display: 'none' },
  }),
};

export interface TabItem {
  value: string;
  label: ReactNode;
  content: ReactNode;
}

export interface TabsProps {
  label: string;
  items: TabItem[];
  value: string;
  onValueChange: (value: string) => void;
  className?: string;
}

/**
 * Tabs whose panels all stay mounted: a hidden panel keeps its state (scroll, inputs) and
 * keeps measuring, so switching back is instant.
 */
export function Tabs({ label, items, value, onValueChange, className }: TabsProps) {
  const service = useMachine(tabs.machine, {
    id: useId(),
    value,
    onValueChange: (details) => onValueChange(details.value),
  });
  const api = tabs.connect(service, normalizeProps);
  const s = tabsRecipe();
  return (
    <div {...api.getRootProps()} className={cx(s.root, layout.root, className)}>
      <div {...api.getListProps()} aria-label={label} className={cx(s.list, layout.list)}>
        {items.map((tab) => (
          <button
            key={tab.value}
            {...api.getTriggerProps({ value: tab.value })}
            className={s.trigger}
          >
            {tab.label}
          </button>
        ))}
        <span {...api.getIndicatorProps()} className={s.indicator} />
      </div>
      {items.map((tab) => (
        <div
          key={tab.value}
          {...api.getContentProps({ value: tab.value })}
          className={cx(s.content, layout.content)}
        >
          {tab.content}
        </div>
      ))}
    </div>
  );
}
