import type { ButtonHTMLAttributes } from 'react';

import { cx, sva } from '#styled-system/css/index.js';

const enabled = '&:not(:disabled, [data-disabled])';

const buttonRecipe = sva({
  slots: ['root'],
  base: {
    root: {
      // Matches the three kinds of icon-only button (a lone glyph, a glyph beside a hidden label, a
      // `data-icon-only` part). Any looser and a clipboard trigger with a text label turns square too.
      '&:is([aria-label]:has(> svg:only-child), :has(> svg:first-child + [data-visually-hidden]:last-child), [data-icon-only])':
        { paddingInline: 'padding.none' },
      '& > svg': { flexShrink: 0 },
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 'gap.inline',
      flexShrink: 0,
      minHeight: 'target.minimum',
      minWidth: 'target.minimum',
      rounded: 'control',
      borderWidth: 'divider',
      borderStyle: 'solid',
      borderColor: 'bg.transparent.default',
      bg: 'bg.transparent.default',
      whiteSpace: 'nowrap',
      textDecoration: 'none',
      cursor: 'pointer',
      userSelect: 'none',
      transitionProperty: 'common',
      transitionDuration: 'interaction',
      transitionTimingFunction: 'interaction',
      outlineColor: 'border.focus.default',
      [`${enabled}:active`]: { transform: 'scale(0.96)' },
      _focusVisible: {
        outlineStyle: 'solid',
        outlineWidth: 'focus',
        outlineOffset: 'padding.compact',
        outlineColor: 'border.focus.default',
      },
      _disabled: {
        cursor: 'not-allowed',
        _highContrast: { color: 'system.grayText', borderColor: 'system.grayText' },
      },
      '&[data-disabled]:not(button)': { pointerEvents: 'none' },
    },
  },
  variants: {
    variant: {
      solid: {
        root: {
          _disabled: {
            bg: 'bg.neutral.subtle',
            borderColor: 'border.neutral.muted',
            color: 'fg.neutral.disabled',
          },
        },
      },
      outline: {
        root: {
          bg: 'bg.raised.default',
          _disabled: {
            bg: 'bg.neutral.subtle',
            borderColor: 'border.neutral.muted',
            color: 'fg.neutral.disabled',
          },
        },
      },
      ghost: {
        root: {
          _disabled: { color: 'fg.neutral.disabled' },
        },
      },
    },
    tone: {
      primary: { root: {} },
      neutral: { root: {} },
      danger: { root: {} },
      success: { root: {} },
      info: { root: {} },
      warning: { root: {} },
    },
    size: {
      xs: {
        root: {
          '&:is([aria-label]:has(> svg:only-child), :has(> svg:first-child + [data-visually-hidden]:last-child), [data-icon-only])':
            { width: 'control.xs', height: 'control.xs' },
          '& > svg': { width: 'icon.xs', height: 'icon.xs' },
          minHeight: 'control.xs',
          paddingInline: 'padding.compact',
          textStyle: 'body.s',
        },
      },
      sm: {
        root: {
          '&:is([aria-label]:has(> svg:only-child), :has(> svg:first-child + [data-visually-hidden]:last-child), [data-icon-only])':
            { width: 'control.sm', height: 'control.sm' },
          '& > svg': { width: 'icon.sm', height: 'icon.sm' },
          minHeight: 'control.sm',
          paddingInline: 'padding.control',
          textStyle: 'body.m',
        },
      },
      md: {
        root: {
          '&:is([aria-label]:has(> svg:only-child), :has(> svg:first-child + [data-visually-hidden]:last-child), [data-icon-only])':
            { width: 'control.md', height: 'control.md' },
          '& > svg': { width: 'icon.sm', height: 'icon.sm' },
          minHeight: 'control.md',
          paddingInline: 'padding.overlay',
          textStyle: 'body.m',
        },
      },
      lg: {
        root: {
          '&:is([aria-label]:has(> svg:only-child), :has(> svg:first-child + [data-visually-hidden]:last-child), [data-icon-only])':
            { width: 'control.lg', height: 'control.lg' },
          '& > svg': { width: 'icon.md', height: 'icon.md' },
          minHeight: 'control.lg',
          paddingInline: 'padding.surface',
          textStyle: 'body.m',
        },
      },
      xl: {
        root: {
          '&:is([aria-label]:has(> svg:only-child), :has(> svg:first-child + [data-visually-hidden]:last-child), [data-icon-only])':
            { width: 'control.xl', height: 'control.xl' },
          '& > svg': { width: 'icon.lg', height: 'icon.lg' },
          minHeight: 'control.xl',
          paddingInline: 'padding.surface',
          textStyle: 'title.s',
        },
      },
    },
  },
  compoundVariants: [
    {
      variant: 'solid',
      tone: 'primary',
      css: {
        root: {
          bg: 'bg.primary.default',
          color: 'fg.onPrimary.default',
          [`${enabled}:hover`]: { bg: 'bg.primary.hover' },
          [`${enabled}:active`]: { bg: 'bg.primary.active' },
        },
      },
    },
    {
      variant: 'solid',
      tone: 'neutral',
      css: {
        root: {
          bg: 'bg.secondary.default',
          color: 'fg.onSecondary.default',
          [`${enabled}:hover`]: { bg: 'bg.secondary.hover' },
          [`${enabled}:active`]: { bg: 'bg.secondary.active' },
        },
      },
    },
    {
      variant: 'solid',
      tone: 'danger',
      css: {
        root: {
          bg: 'bg.error.default',
          color: 'fg.onError.default',
          [`${enabled}:hover`]: { bg: 'bg.error.hover' },
          [`${enabled}:active`]: { bg: 'bg.error.active' },
        },
      },
    },
    {
      variant: 'solid',
      tone: 'success',
      css: {
        root: {
          bg: 'bg.success.default',
          color: 'fg.onSuccess.default',
          [`${enabled}:hover`]: { bg: 'bg.success.hover' },
          [`${enabled}:active`]: { bg: 'bg.success.active' },
        },
      },
    },
    {
      variant: 'solid',
      tone: 'info',
      css: {
        root: {
          bg: 'bg.info.default',
          color: 'fg.onInfo.default',
          [`${enabled}:hover`]: { bg: 'bg.info.hover' },
          [`${enabled}:active`]: { bg: 'bg.info.active' },
        },
      },
    },
    {
      variant: 'solid',
      tone: 'warning',
      css: {
        root: {
          bg: 'bg.warning.default',
          color: 'fg.onWarning.default',
          [`${enabled}:hover`]: { bg: 'bg.warning.hover' },
          [`${enabled}:active`]: { bg: 'bg.warning.active' },
        },
      },
    },
    {
      variant: 'outline',
      tone: 'primary',
      css: {
        root: {
          borderColor: 'bg.primary.default',
          color: 'fg.primary.default',
          [`${enabled}:hover`]: { bg: 'bg.primary.subtle' },
        },
      },
    },
    {
      variant: 'outline',
      tone: 'neutral',
      css: {
        root: {
          borderColor: 'border.neutral.default',
          color: 'fg.neutral.default',
          [`${enabled}:hover`]: { bg: 'bg.secondary.hover', borderColor: 'border.neutral.strong' },
        },
      },
    },
    {
      variant: 'outline',
      tone: 'danger',
      css: {
        root: {
          borderColor: 'bg.error.default',
          color: 'fg.error.default',
          [`${enabled}:hover`]: { bg: 'bg.error.subtle' },
        },
      },
    },
    {
      variant: 'outline',
      tone: 'success',
      css: {
        root: {
          borderColor: 'bg.success.default',
          color: 'fg.success.default',
          [`${enabled}:hover`]: { bg: 'bg.success.subtle' },
        },
      },
    },
    {
      variant: 'outline',
      tone: 'info',
      css: {
        root: {
          borderColor: 'bg.info.default',
          color: 'fg.info.default',
          [`${enabled}:hover`]: { bg: 'bg.info.subtle' },
        },
      },
    },
    {
      variant: 'outline',
      tone: 'warning',
      css: {
        root: {
          borderColor: 'bg.warning.default',
          color: 'fg.warning.default',
          [`${enabled}:hover`]: { bg: 'bg.warning.subtle' },
        },
      },
    },
    {
      variant: 'ghost',
      tone: 'primary',
      css: {
        root: {
          color: 'fg.primary.default',
          [`${enabled}:hover`]: { bg: 'bg.primary.subtle' },
        },
      },
    },
    {
      variant: 'ghost',
      tone: 'neutral',
      css: {
        root: {
          color: 'fg.neutral.default',
          [`${enabled}:hover`]: { bg: 'bg.secondary.hover' },
        },
      },
    },
    {
      variant: 'ghost',
      tone: 'danger',
      css: {
        root: {
          color: 'fg.error.default',
          [`${enabled}:hover`]: { bg: 'bg.error.subtle' },
        },
      },
    },
    {
      variant: 'ghost',
      tone: 'success',
      css: {
        root: {
          color: 'fg.success.default',
          [`${enabled}:hover`]: { bg: 'bg.success.subtle' },
        },
      },
    },
    {
      variant: 'ghost',
      tone: 'info',
      css: {
        root: {
          color: 'fg.info.default',
          [`${enabled}:hover`]: { bg: 'bg.info.subtle' },
        },
      },
    },
    {
      variant: 'ghost',
      tone: 'warning',
      css: {
        root: {
          color: 'fg.warning.default',
          [`${enabled}:hover`]: { bg: 'bg.warning.subtle' },
        },
      },
    },
  ],
  defaultVariants: { variant: 'solid', tone: 'primary', size: 'md' },
});

export type ButtonVariant = 'solid' | 'outline' | 'ghost';
export type ButtonTone = 'primary' | 'neutral' | 'danger' | 'success' | 'info' | 'warning';
export type ControlSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  tone?: ButtonTone;
  size?: ControlSize;
}

/** Class of a button, for elements other than `Button` that look like one. */
export function buttonClass(
  variant: ButtonVariant = 'outline',
  tone: ButtonTone = 'neutral',
  size: ControlSize = 'sm',
): string {
  return buttonRecipe({ variant, tone, size }).root;
}

/** A button; with an svg as its only child and an `aria-label` it becomes a square icon button. */
export function Button({
  variant = 'outline',
  tone = 'neutral',
  size = 'sm',
  className,
  ...props
}: ButtonProps) {
  return (
    <button type="button" {...props} className={cx(buttonClass(variant, tone, size), className)} />
  );
}
