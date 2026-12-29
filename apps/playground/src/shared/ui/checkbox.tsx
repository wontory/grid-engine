import * as checkbox from '@zag-js/checkbox';
import { normalizeProps, useMachine } from '@zag-js/react';
import { Check, Minus } from 'lucide-react';
import { useId } from 'react';
import type { ReactNode } from 'react';

import { css, cx, sva } from '#styled-system/css/index.js';

import type { ControlSize } from './button';

const checkboxRecipe = sva({
  slots: ['root', 'label', 'control', 'indicator', 'hiddenInput'],
  base: {
    hiddenInput: {},
    root: {
      display: 'inline-flex',
      alignItems: 'center',
      verticalAlign: 'middle',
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
      justifyContent: 'center',
      flexShrink: 0,
      rounded: 'inset',
      borderWidth: 'divider',
      borderStyle: 'solid',
      borderColor: 'border.neutral.strong',
      bg: 'bg.raised.default',
      outlineColor: 'border.focus.default',
      transitionProperty: 'common',
      transitionDuration: 'interaction',
      transitionTimingFunction: 'interaction',
      '&[data-active]:not([data-disabled], [data-readonly])': { transform: 'scale(0.9)' },
      '&:is(:hover, [data-hover]):not([data-disabled], [data-readonly], [data-invalid], [aria-invalid=true], [data-state=checked], [data-state=indeterminate])':
        { borderColor: 'fg.neutral.muted' },
      _checked: {
        bg: 'bg.primary.default',
        color: 'fg.onPrimary.default',
        borderColor: 'bg.primary.default',
        _highContrast: {
          bg: 'system.highlight',
          borderColor: 'system.highlight',
          color: 'system.highlightText',
        },
        _disabled: { bg: 'bg.primary.disabled', borderColor: 'bg.primary.disabled' },
      },
      _indeterminate: {
        bg: 'bg.primary.default',
        color: 'fg.onPrimary.default',
        borderColor: 'bg.primary.default',
        _highContrast: {
          bg: 'system.highlight',
          borderColor: 'system.highlight',
          color: 'system.highlightText',
        },
        _disabled: { bg: 'bg.primary.disabled', borderColor: 'bg.primary.disabled' },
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
        _checked: { bg: 'bg.primary.subtle', color: 'fg.primary.default' },
        _indeterminate: { bg: 'bg.primary.subtle', color: 'fg.primary.default' },
      },
      _disabled: {
        bg: 'bg.raised.default',
        borderColor: 'border.neutral.muted',
        _highContrast: { borderColor: 'system.grayText', color: 'system.grayText' },
      },
    },
    indicator: {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: 'fill',
      height: 'fill',
      pointerEvents: 'none',
      '& svg': { width: 'fill', height: 'fill' },
    },
  },
  variants: {
    size: {
      xs: {
        root: { gap: 'gap.inline', textStyle: 'label.s' },
        control: { width: 'icon.xs', height: 'icon.xs' },
      },
      sm: {
        root: { gap: 'gap.inline', textStyle: 'label.s' },
        control: { width: 'icon.sm', height: 'icon.sm' },
      },
      md: {
        root: { textStyle: 'label.m' },
        control: { width: 'icon.sm', height: 'icon.sm' },
      },
      lg: {
        root: { textStyle: 'label.m' },
        control: { width: 'icon.md', height: 'icon.md' },
      },
      xl: {
        root: { textStyle: 'title.s' },
        control: { width: 'icon.lg', height: 'icon.lg' },
      },
    },
  },
  defaultVariants: { size: 'md' },
});

// Keeps the visually hidden input inside the label instead of the nearest scroll area.
const anchor = css({ position: 'relative' });

export interface CheckboxProps {
  checked: boolean | 'indeterminate';
  onCheckedChange: (checked: boolean) => void;
  size?: ControlSize;
  disabled?: boolean;
  /** Visible label; without one, pass `aria-label`. */
  children?: ReactNode;
  'aria-label'?: string;
}

/** A checkbox for a setting or a list entry; `indeterminate` shows a dash. */
export function Checkbox({
  checked,
  onCheckedChange,
  size = 'sm',
  disabled,
  children,
  'aria-label': ariaLabel,
}: CheckboxProps) {
  const service = useMachine(checkbox.machine, {
    id: useId(),
    checked,
    disabled,
    onCheckedChange: (details) => onCheckedChange(details.checked === true),
  });
  const api = checkbox.connect(service, normalizeProps);
  const s = checkboxRecipe({ size });
  return (
    <label {...api.getRootProps()} className={cx(s.root, anchor)}>
      <span {...api.getControlProps()} className={s.control}>
        <span {...api.getIndicatorProps()} className={api.checkedState ? s.indicator : undefined}>
          {api.indeterminate ? <Minus aria-hidden="true" /> : <Check aria-hidden="true" />}
        </span>
      </span>
      {children && (
        <span {...api.getLabelProps()} className={s.label}>
          {children}
        </span>
      )}
      <input {...api.getHiddenInputProps()} aria-label={ariaLabel} />
    </label>
  );
}

const visuallyHidden = css({
  position: 'absolute',
  width: '[1px]',
  height: '[1px]',
  margin: '[-1px]',
  overflow: 'hidden',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
});

const row = checkboxRecipe({ size: 'sm' });

export interface RowCheckboxProps {
  checked: boolean;
  onChange: () => void;
  'aria-label': string;
}

/**
 * The same look as `Checkbox`, built on a native input with no state machine. Meant for places that
 * render many at once and mount them while scrolling, such as one per grid row.
 */
export function RowCheckbox({ checked, onChange, 'aria-label': ariaLabel }: RowCheckboxProps) {
  const state = checked ? 'checked' : 'unchecked';
  return (
    <label className={cx(row.root, anchor)}>
      <input
        type="checkbox"
        className={visuallyHidden}
        checked={checked}
        onChange={onChange}
        aria-label={ariaLabel}
      />
      <span className={row.control} data-state={state}>
        {checked && (
          <span className={row.indicator} data-state={state}>
            <Check aria-hidden="true" />
          </span>
        )}
      </span>
    </label>
  );
}
