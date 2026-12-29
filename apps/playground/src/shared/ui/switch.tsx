import { normalizeProps, useMachine } from '@zag-js/react';
import * as zagSwitch from '@zag-js/switch';
import { useId } from 'react';
import type { ReactNode } from 'react';

import { css, cx, sva } from '#styled-system/css/index.js';

import type { ControlSize } from './button';

const switchRecipe = sva({
  slots: ['root', 'label', 'control', 'thumb', 'hiddenInput'],
  base: {
    hiddenInput: {},
    root: {
      display: 'inline-flex',
      alignItems: 'center',
      gap: 'gap.related',
      minHeight: 'target.minimum',
      color: 'fg.neutral.default',
      cursor: 'pointer',
      _readOnly: { cursor: 'default' },
      _disabled: { color: 'fg.neutral.disabled', cursor: 'not-allowed' },
    },
    label: {
      userSelect: 'none',
    },
    control: {
      display: 'inline-flex',
      alignItems: 'center',
      flexShrink: 0,
      rounded: 'pill',
      borderWidth: 'divider',
      borderStyle: 'solid',
      borderColor: 'bg.transparent.default',
      bg: 'border.neutral.strong',
      paddingInline: 'var(--switch-inset)',
      '--switch-inset':
        'calc((var(--switch-height) - var(--switch-thumb)) / 2 - token(borderWidths.divider))',
      '--switch-travel':
        'calc(var(--switch-width) - var(--switch-thumb) - 2 * var(--switch-inset) - 2 * token(borderWidths.divider))',
      width: 'var(--switch-width)',
      height: 'var(--switch-height)',
      outlineColor: 'border.focus.default',
      transitionProperty: 'colors',
      transitionDuration: 'interaction',
      transitionTimingFunction: 'interaction',
      '&:is(:hover, [data-hover]):not([data-disabled], [data-readonly], [data-state=checked])': {
        bg: 'fg.neutral.subtle',
      },
      '&:is(:hover, [data-hover])[data-state=checked]:not([data-disabled], [data-readonly])': {
        bg: 'bg.primary.hover',
      },
      _checked: {
        bg: 'bg.primary.default',
        _highContrast: { bg: 'system.highlight', borderColor: 'system.highlight' },
        _disabled: { bg: 'bg.primary.disabled' },
      },
      _focusVisible: {
        outlineStyle: 'solid',
        outlineWidth: 'focus',
        outlineOffset: 'padding.compact',
        outlineColor: 'border.focus.default',
      },
      _invalid: {
        borderColor: 'bg.error.default',
        outlineStyle: 'solid',
        outlineWidth: 'divider',
        outlineOffset: 'padding.none',
        outlineColor: 'bg.error.default',
        _focusVisible: {
          outlineWidth: 'focus',
          outlineOffset: 'padding.compact',
          outlineColor: 'border.focus.default',
        },
      },
      _readOnly: {
        bg: 'bg.neutral.subtle',
        borderStyle: 'dashed',
        borderColor: 'border.neutral.strong',
        _checked: {
          bg: 'bg.primary.subtle',
          borderColor: 'bg.primary.default',
          _highContrast: { borderColor: 'system.highlight' },
        },
      },
      _disabled: {
        bg: 'bg.neutral.muted',
        _highContrast: { borderColor: 'system.grayText' },
      },
    },
    thumb: {
      flexShrink: 0,
      width: 'var(--switch-thumb)',
      height: 'var(--switch-thumb)',
      rounded: 'pill',
      bg: 'bg.raised.default',
      boxShadow: 'raised',
      pointerEvents: 'none',
      transitionProperty: 'common',
      transitionDuration: 'interaction',
      transitionTimingFunction: 'interaction',
      _highContrast: { bg: 'system.canvasText' },
      _checked: {
        transform: 'translateX(var(--switch-travel))',
        _highContrast: { bg: 'system.highlightText' },
      },
      _rtl: { _checked: { transform: 'translateX(calc(var(--switch-travel) * -1))' } },
      _readOnly: {
        bg: 'border.neutral.strong',
        boxShadow: 'flat',
        _highContrast: { bg: 'system.canvasText' },
        _checked: { bg: 'bg.primary.default', _highContrast: { bg: 'system.highlight' } },
      },
      _disabled: { boxShadow: 'flat', _highContrast: { bg: 'system.grayText' } },
    },
  },
  variants: {
    size: {
      xs: {
        root: { gap: 'gap.inline', textStyle: 'label.s' },
        control: {
          '--switch-width': '{sizes.icon.md}',
          '--switch-height': '{sizes.icon.xs}',
          '--switch-thumb': 'calc({sizes.icon.xs} - {spacing.padding.compact})',
        },
      },
      sm: {
        root: { gap: 'gap.inline', textStyle: 'label.s' },
        control: {
          '--switch-width': '{sizes.control.sm}',
          '--switch-height': '{sizes.icon.sm}',
          '--switch-thumb': 'calc({sizes.icon.sm} - {spacing.padding.compact})',
        },
      },
      md: {
        root: { textStyle: 'label.m' },
        control: {
          '--switch-width': '{sizes.control.md}',
          '--switch-height': '{sizes.icon.md}',
          '--switch-thumb': 'calc({sizes.icon.md} - {spacing.padding.compact})',
        },
      },
      lg: {
        root: { textStyle: 'label.m' },
        control: {
          '--switch-width': '{sizes.control.lg}',
          '--switch-height': '{sizes.icon.lg}',
          '--switch-thumb': 'calc({sizes.icon.lg} - {spacing.padding.compact})',
        },
      },
      xl: {
        root: { textStyle: 'title.s' },
        control: {
          '--switch-width': '{sizes.control.xl}',
          '--switch-height': '{sizes.icon.xl}',
          '--switch-thumb': 'calc({sizes.icon.xl} - {spacing.padding.compact})',
        },
      },
    },
  },
  defaultVariants: { size: 'md' },
});

// Keeps the visually hidden input inside the label instead of the nearest scroll area.
const anchor = css({ position: 'relative' });

export interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  children: ReactNode;
  size?: ControlSize;
  disabled?: boolean;
  className?: string;
}

/** Turns one setting on or off, effective immediately. The children are its label. */
export function Switch({
  checked,
  onCheckedChange,
  children,
  size = 'md',
  disabled,
  className,
}: SwitchProps) {
  const service = useMachine(zagSwitch.machine, {
    id: useId(),
    checked,
    disabled,
    onCheckedChange: (details) => onCheckedChange(details.checked),
  });
  const api = zagSwitch.connect(service, normalizeProps);
  const s = switchRecipe({ size });
  return (
    <label {...api.getRootProps()} className={cx(s.root, anchor, className)}>
      <input {...api.getHiddenInputProps()} />
      <span {...api.getControlProps()} className={s.control}>
        <span {...api.getThumbProps()} className={s.thumb} />
      </span>
      <span {...api.getLabelProps()} className={s.label}>
        {children}
      </span>
    </label>
  );
}
