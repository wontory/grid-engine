import type { HTMLAttributes } from 'react';

import { cx, sva } from '#styled-system/css/index.js';

import type { ControlSize } from './button';

const badgeRecipe = sva({
  slots: ['root'],
  base: {
    root: {
      display: 'inline-flex',
      alignItems: 'center',
      gap: 'gap.inline',
      flexShrink: 0,
      rounded: 'pill',
      whiteSpace: 'nowrap',
      bg: 'bg.secondary.default',
      color: 'fg.onSecondary.default',
      '& > svg': { flexShrink: 0 },
      '&[data-tone=info]': { bg: 'bg.info.subtle', color: 'fg.info.default' },
      '&[data-tone=success]': { bg: 'bg.success.subtle', color: 'fg.success.default' },
      '&[data-tone=warning]': { bg: 'bg.warning.subtle', color: 'fg.warning.default' },
      '&[data-tone=danger]': { bg: 'bg.error.subtle', color: 'fg.error.default' },
      _highContrast: {
        borderWidth: 'divider',
        borderStyle: 'solid',
        borderColor: 'system.canvasText',
      },
    },
  },
  variants: {
    size: {
      xs: {
        root: {
          '& > svg': { width: 'icon.xs', height: 'icon.xs' },
          paddingInline: 'padding.compact',
          textStyle: 'body.s',
        },
      },
      sm: {
        root: {
          '& > svg': { width: 'icon.xs', height: 'icon.xs' },
          paddingInline: 'padding.compact',
          textStyle: 'detail',
        },
      },
      md: {
        root: {
          '& > svg': { width: 'icon.xs', height: 'icon.xs' },
          paddingInline: 'padding.control',
          textStyle: 'detail',
        },
      },
      lg: {
        root: {
          '& > svg': { width: 'icon.sm', height: 'icon.sm' },
          paddingInline: 'padding.control',
          textStyle: 'body.m',
        },
      },
      xl: {
        root: {
          '& > svg': { width: 'icon.sm', height: 'icon.sm' },
          paddingInline: 'padding.overlay',
          textStyle: 'body.m',
        },
      },
    },
  },
  defaultVariants: { size: 'md' },
});

export type BadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  size?: ControlSize;
}

/** A small pill for a count or a status; the tone sets its color. */
export function Badge({ tone = 'neutral', size = 'sm', className, ...props }: BadgeProps) {
  return (
    <span
      {...props}
      data-tone={tone === 'neutral' ? undefined : tone}
      className={cx(badgeRecipe({ size }).root, className)}
    />
  );
}
