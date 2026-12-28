import { normalizeProps, Portal, useMachine } from '@zag-js/react';
import * as select from '@zag-js/select';
import { Check, ChevronsUpDown } from 'lucide-react';
import { useId, useMemo } from 'react';

import { css, cx, sva } from '#styled-system/css/index.js';

import type { ControlSize } from './button';
import { fieldClass } from './text-input';

const selectRecipe = sva({
  slots: [
    'label',
    'positioner',
    'trigger',
    'indicator',
    'clearTrigger',
    'item',
    'itemText',
    'itemIndicator',
    'itemGroup',
    'itemGroupLabel',
    'list',
    'content',
    'root',
    'control',
    'valueText',
    'hiddenSelect',
  ],
  base: {
    hiddenSelect: {},
    root: {
      display: 'flex',
      flexDirection: 'column',
      gap: 'gap.inline',
    },
    label: {
      textStyle: 'label.s',
      color: 'fg.neutral.muted',
      _disabled: { color: 'fg.neutral.disabled' },
    },
    control: {
      display: 'flex',
      alignItems: 'center',
      gap: 'gap.inline',
      position: 'relative',
      '--select-clear-room': 'calc(token(sizes.target.minimum) + token(spacing.gap.inline))',
      '&:has(> [data-part=clear-trigger]:not([hidden])) > [data-part=trigger] > [data-part=value-text]':
        { marginInlineEnd: 'var(--select-clear-room)' },
    },
    trigger: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 'gap.inline',
      textAlign: 'start',
      '&[data-state=open]:hover': { borderColor: 'border.focus.default' },
      '&[data-state=open]': {
        borderColor: 'border.focus.default',
        outlineStyle: 'solid',
        outlineWidth: 'divider',
        outlineOffset: 'padding.none',
        outlineColor: 'border.focus.default',
      },
      '&[data-state=open]:is([data-invalid], [aria-invalid=true])': {
        borderColor: 'bg.error.default',
        outlineWidth: 'focus',
        outlineColor: 'border.focus.default',
      },
      '&[data-placeholder-shown]': { color: 'fg.neutral.subtle' },
    },
    valueText: {
      flex: '1',
      minWidth: 'none',
      overflowWrap: 'anywhere',
    },
    indicator: {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
      color: 'fg.neutral.default',
      transitionProperty: 'common',
      transitionDuration: 'interaction',
      transitionTimingFunction: 'interaction',
      _disabled: { color: 'fg.neutral.disabled' },
    },
    clearTrigger: {
      position: 'absolute',
      insetInlineEnd: 'var(--select-clear-end)',
      insetBlock: 'padding.none',
      marginBlock: 'auto',
      height: 'target.minimum',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
      minWidth: 'target.minimum',
      minHeight: 'target.minimum',
      rounded: 'control',
      color: 'fg.neutral.subtle',
      transitionProperty: 'colors',
      transitionDuration: 'interaction',
      transitionTimingFunction: 'interaction',
      outlineColor: 'border.focus.default',
      '&:not(:disabled, [data-disabled], [data-readonly]):hover': {
        bg: 'bg.secondary.hover',
        color: 'fg.neutral.default',
      },
      '&:not(:disabled, [data-disabled], [data-readonly]):active': {
        bg: 'bg.secondary.active',
        color: 'fg.neutral.default',
      },
      _focusVisible: {
        outlineStyle: 'solid',
        outlineWidth: 'focus',
        outlineOffset: 'padding.compact',
        outlineColor: 'border.focus.default',
      },
      _disabled: {
        color: 'fg.neutral.disabled',
        cursor: 'not-allowed',
        _highContrast: { color: 'system.grayText', borderColor: 'system.grayText' },
      },
    },
    positioner: {
      zIndex: 'calc(var(--layer-base, 1000) + var(--layer-index, 0))',
    },
    content: {
      layerStyle: 'reveal',
      zIndex: 'calc(var(--layer-base, 1000) + var(--layer-index, 0))',
      display: 'flex',
      flexDirection: 'column',
      minWidth: 'surface.overlayMin',
      maxWidth: 'surface.overlayMax',
      maxHeight: 'surface.overlayMax',
      overflowY: 'auto',
      paddingBlock: 'padding.compact',
      paddingInline: 'padding.none',
      rounded: 'overlay',
      borderWidth: 'divider',
      borderStyle: 'solid',
      borderColor: 'border.neutral.subtle',
      bg: 'bg.overlay.default',
      color: 'fg.neutral.default',
      boxShadow: 'overlay',
      pointerEvents: 'auto',
    },
    list: {
      display: 'flex',
      flexDirection: 'column',
      outline: 'none',
    },
    itemGroup: {
      display: 'flex',
      flexDirection: 'column',
      '&:not(:last-of-type)': {
        paddingBlockEnd: 'padding.compact',
        marginBlockEnd: 'padding.compact',
        borderBlockEndWidth: 'divider',
        borderBlockEndStyle: 'solid',
        borderColor: 'border.neutral.muted',
      },
    },
    itemGroupLabel: {
      paddingInline: 'padding.control',
      paddingBlock: 'padding.compact',
      textStyle: 'detail',
      color: 'fg.neutral.subtle',
    },
    item: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 'gap.related',
      minHeight: 'target.minimum',
      paddingInline: 'padding.control',
      color: 'fg.neutral.default',
      cursor: 'default',
      userSelect: 'none',
      '&[data-state=checked]': { color: 'fg.primary.default' },
      _highlighted: {
        bg: 'bg.secondary.default',
        color: 'fg.neutral.default',
        '&[data-state=checked]': { color: 'fg.primary.default' },
        _highContrast: { bg: 'system.highlight', color: 'system.highlightText' },
      },
      _disabled: {
        color: 'fg.neutral.disabled',
        cursor: 'not-allowed',
        _highContrast: { color: 'system.grayText' },
      },
    },
    itemText: {
      overflowWrap: 'anywhere',
    },
    itemIndicator: {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
      color: 'fg.primary.default',
      '[data-disabled] > &': {
        color: 'fg.neutral.disabled',
        _highContrast: { color: 'system.grayText' },
      },
    },
  },
  variants: {
    size: {
      xs: {
        control: {
          '--select-clear-end':
            'calc(token(borderWidths.divider) + token(spacing.padding.compact) + token(sizes.icon.xs) + token(spacing.gap.inline))',
        },
        item: { minHeight: 'control.xs', textStyle: 'detail' },
        indicator: { '& svg': { width: 'icon.xs', height: 'icon.xs' } },
        clearTrigger: { '& svg': { width: 'icon.xs', height: 'icon.xs' } },
        itemIndicator: { '& svg': { width: 'icon.xs', height: 'icon.xs' } },
      },
      sm: {
        control: {
          '--select-clear-end':
            'calc(token(borderWidths.divider) + token(spacing.padding.control) + token(sizes.icon.sm) + token(spacing.gap.inline))',
        },
        item: { minHeight: 'target.minimum', textStyle: 'detail' },
        indicator: { '& svg': { width: 'icon.sm', height: 'icon.sm' } },
        clearTrigger: { '& svg': { width: 'icon.sm', height: 'icon.sm' } },
        itemIndicator: { '& svg': { width: 'icon.sm', height: 'icon.sm' } },
      },
      md: {
        control: {
          '--select-clear-end':
            'calc(token(borderWidths.divider) + token(spacing.padding.control) + token(sizes.icon.md) + token(spacing.gap.inline))',
        },
        item: { minHeight: 'control.sm', textStyle: 'body.m' },
        indicator: { '& svg': { width: 'icon.md', height: 'icon.md' } },
        clearTrigger: { '& svg': { width: 'icon.sm', height: 'icon.sm' } },
        itemIndicator: { '& svg': { width: 'icon.sm', height: 'icon.sm' } },
      },
      lg: {
        control: {
          '--select-clear-end':
            'calc(token(borderWidths.divider) + token(spacing.padding.control) + token(sizes.icon.md) + token(spacing.gap.inline))',
        },
        item: { minHeight: 'control.md', textStyle: 'body.m' },
        indicator: { '& svg': { width: 'icon.md', height: 'icon.md' } },
        clearTrigger: { '& svg': { width: 'icon.md', height: 'icon.md' } },
        itemIndicator: { '& svg': { width: 'icon.md', height: 'icon.md' } },
      },
      xl: {
        control: {
          '--select-clear-end':
            'calc(token(borderWidths.divider) + token(spacing.padding.surface) + token(sizes.icon.lg) + token(spacing.gap.inline))',
        },
        item: { minHeight: 'control.lg', textStyle: 'body.m' },
        indicator: { '& svg': { width: 'icon.lg', height: 'icon.lg' } },
        clearTrigger: { '& svg': { width: 'icon.lg', height: 'icon.lg' } },
        itemIndicator: { '& svg': { width: 'icon.lg', height: 'icon.lg' } },
      },
    },
  },
  defaultVariants: { size: 'md' },
});

// The trigger keeps one line: a value that does not fit is cut off with an ellipsis.
const oneLine = css({ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' });

export interface SelectProps<T extends string> {
  label: string;
  value: T;
  onValueChange: (value: T) => void;
  items: readonly (readonly [value: T, label: string])[];
  size?: ControlSize;
  className?: string;
}

/** Picks one of a few options; one is always chosen. */
export function Select<T extends string>({
  label,
  value,
  onValueChange,
  items,
  size = 'sm',
  className,
}: SelectProps<T>) {
  const collection = useMemo(
    () => select.collection({ items, itemToValue: (i) => i[0], itemToString: (i) => i[1] }),
    [items],
  );
  const service = useMachine(select.machine, {
    id: useId(),
    collection,
    value: [value],
    onValueChange: (details) => {
      const next = items.find(([option]) => option === details.value[0]);
      if (next) onValueChange(next[0]);
    },
  });
  const api = select.connect(service, normalizeProps);
  const s = selectRecipe({ size });
  return (
    <div {...api.getRootProps()} className={cx(s.root, className)}>
      <div {...api.getControlProps()} className={s.control}>
        <button
          {...api.getTriggerProps()}
          aria-label={label}
          className={fieldClass(size, selectRecipe.raw({ size }).trigger)}
        >
          <span {...api.getValueTextProps()} className={cx(s.valueText, oneLine)}>
            {api.valueAsString}
          </span>
          <span {...api.getIndicatorProps()} className={s.indicator}>
            <ChevronsUpDown aria-hidden="true" />
          </span>
        </button>
      </div>
      <Portal>
        <div {...api.getPositionerProps()} className={s.positioner}>
          <div {...api.getContentProps()} className={s.content}>
            {items.map((item) => (
              <div key={item[0]} {...api.getItemProps({ item })} className={s.item}>
                <span {...api.getItemTextProps({ item })} className={s.itemText}>
                  {item[1]}
                </span>
                <span {...api.getItemIndicatorProps({ item })} className={s.itemIndicator}>
                  <Check aria-hidden="true" />
                </span>
              </div>
            ))}
          </div>
        </div>
      </Portal>
      <select {...api.getHiddenSelectProps()} />
    </div>
  );
}
