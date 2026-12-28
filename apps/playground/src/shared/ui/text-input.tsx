import type { InputHTMLAttributes } from 'react';

import { css, cx, sva } from '#styled-system/css/index.js';

import type { ControlSize } from './button';

export const textInputWrapperClass = css({ position: 'relative', display: 'block', width: 'fill' });

export const textInputCountClass = css({
  position: 'absolute',
  insetBlock: 'padding.none',
  insetInlineEnd: 'padding.control',
  display: 'flex',
  alignItems: 'center',
  pointerEvents: 'none',
  textStyle: 'detail',
  color: 'fg.neutral.subtle',
  fontVariantNumeric: 'tabular-nums',
  whiteSpace: 'nowrap',
  '&[data-near-limit]': { color: 'fg.neutral.muted' },
});

const invalid = '&:is([data-invalid], [aria-invalid=true])';

const readOnly = '&:is([data-readonly], [readonly], :has(input[readonly]))';

const hoverable =
  '&:hover:not(:disabled, [data-disabled], [data-readonly], [readonly], :has(input[readonly]), [data-invalid], [aria-invalid=true], :focus-within)';

const textInputRecipe = sva({
  slots: ['root'],
  base: {
    root: {
      display: 'block',
      width: 'fill',
      minWidth: 'target.minimum',
      minHeight: 'target.minimum',
      margin: 'padding.none',
      rounded: 'control',
      borderWidth: 'divider',
      borderStyle: 'solid',
      borderColor: 'border.neutral.default',
      bg: 'bg.raised.default',
      color: 'fg.neutral.default',
      transitionProperty: 'colors',
      transitionDuration: 'interaction',
      transitionTimingFunction: 'interaction',
      _placeholder: { color: 'fg.neutral.subtle' },
      '&[data-show-count]': { paddingInlineEnd: 'var(--count-room)' },
      [hoverable]: {
        borderColor: 'bg.primary.default',
      },
      _focusWithin: {
        borderColor: 'border.focus.default',
        outlineStyle: 'solid',
        outlineWidth: 'divider',
        outlineOffset: 'padding.none',
        outlineColor: 'border.focus.default',
      },
      [invalid]: {
        borderColor: 'bg.error.default',
        outlineStyle: 'solid',
        outlineWidth: 'divider',
        outlineOffset: 'padding.none',
        outlineColor: 'bg.error.default',
        _focusWithin: {
          borderColor: 'bg.error.default',
          outlineWidth: 'focus',
          outlineColor: 'border.focus.default',
        },
      },
      [readOnly]: { bg: 'bg.neutral.subtle', borderStyle: 'dashed', cursor: 'default' },
      _disabled: {
        bg: 'bg.secondary.default',
        borderColor: 'border.neutral.default',
        color: 'fg.neutral.disabled',
        cursor: 'not-allowed',
        _highContrast: { borderColor: 'system.grayText', color: 'system.grayText' },
      },
    },
  },
  variants: {
    size: {
      xs: {
        root: { minHeight: 'control.xs', paddingInline: 'padding.compact', textStyle: 'detail' },
      },
      sm: {
        root: { minHeight: 'control.sm', paddingInline: 'padding.control', textStyle: 'body.m' },
      },
      md: {
        root: { minHeight: 'control.md', paddingInline: 'padding.control', textStyle: 'body.m' },
      },
      lg: {
        root: { minHeight: 'control.lg', paddingInline: 'padding.control', textStyle: 'body.m' },
      },
      xl: {
        root: { minHeight: 'control.xl', paddingInline: 'padding.surface', textStyle: 'title.s' },
      },
    },
  },
  defaultVariants: { size: 'md' },
});

export interface TextInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  size?: ControlSize;
}

export function TextInput({ size = 'sm', className, ...props }: TextInputProps) {
  return <input {...props} className={cx(textInputRecipe({ size }).root, className)} />;
}

/** Class of a control with the text-field look (select triggers), merged with its own styles. */
export const fieldClass = (size: ControlSize, own?: Parameters<typeof css>[0]) =>
  css(textInputRecipe.raw({ size }).root, own);
