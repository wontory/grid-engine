import { normalizeProps, Portal, useMachine } from '@zag-js/react';
import * as tooltip from '@zag-js/tooltip';
import { useId } from 'react';
import type { HTMLAttributes, ReactNode } from 'react';

import { sva } from '#styled-system/css/index.js';

const tooltipRecipe = sva({
  slots: ['trigger', 'arrow', 'arrowTip', 'positioner', 'content'],
  base: {
    trigger: {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 'gap.inline',
      minWidth: 'target.minimum',
      minHeight: 'target.minimum',
      rounded: 'control',
      borderWidth: 'divider',
      borderStyle: 'solid',
      borderColor: 'border.neutral.default',
      bg: 'bg.raised.default',
      color: 'fg.neutral.muted',
      textStyle: 'body.m',
      cursor: 'pointer',
      transitionProperty: 'common',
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
        transform: 'scale(0.96)',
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
    arrow: {
      '--arrow-size': 'sizes.icon.xs',
      '--arrow-background': 'colors.bg.inverse.default',
    },
    arrowTip: {
      boxShadow: 'overlay',
      clipPath: 'polygon(-100% -100%, 200% -100%, -100% 200%)',
      borderStyle: 'solid',
      borderColor: 'border.neutral.subtle',
      borderWidth: 'none',
      borderTopWidth: 'divider',
      borderLeftWidth: 'divider',
    },
    positioner: {
      zIndex: 'calc(var(--layer-base, 1000) + var(--layer-index, 0))',
    },
    content: {
      layerStyle: 'reveal',
      zIndex: 'calc(var(--layer-base, 1000) + var(--layer-index, 0))',
      maxWidth: 'surface.overlayMax',
      paddingBlock: 'padding.control',
      paddingInline: 'padding.overlay',
      rounded: 'overlay',
      borderWidth: 'divider',
      borderStyle: 'solid',
      borderColor: 'border.neutral.subtle',
      bg: 'bg.inverse.default',
      color: 'fg.onEmphasis.default',
      boxShadow: 'overlay',
      textStyle: 'detail',
    },
  },
  variants: {
    size: {
      xs: {
        trigger: { minHeight: 'control.xs', paddingInline: 'padding.compact', textStyle: 'detail' },
        content: {
          paddingBlock: 'padding.none',
          paddingInline: 'padding.compact',
          textStyle: 'body.s',
        },
        arrow: { '--arrow-size': 'sizes.icon.xs' },
      },
      sm: {
        trigger: { minHeight: 'control.sm', paddingInline: 'padding.control' },
        content: {
          paddingBlock: 'padding.compact',
          paddingInline: 'padding.control',
          textStyle: 'body.s',
        },
        arrow: { '--arrow-size': 'sizes.icon.xs' },
      },
      md: {
        trigger: { minHeight: 'control.md', paddingInline: 'padding.overlay' },
        content: {
          paddingBlock: 'padding.control',
          paddingInline: 'padding.overlay',
          textStyle: 'detail',
        },
        arrow: { '--arrow-size': 'sizes.icon.xs' },
      },
      lg: {
        trigger: { minHeight: 'control.lg', paddingInline: 'padding.surface' },
        content: {
          paddingBlock: 'padding.control',
          paddingInline: 'padding.overlay',
          textStyle: 'body.m',
        },
        arrow: { '--arrow-size': 'sizes.icon.sm' },
      },
      xl: {
        trigger: { minHeight: 'control.xl', paddingInline: 'rhythm.normal', textStyle: 'title.s' },
        content: {
          paddingBlock: 'padding.overlay',
          paddingInline: 'padding.surface',
          textStyle: 'body.m',
        },
        arrow: { '--arrow-size': 'sizes.icon.sm' },
      },
    },
  },
  defaultVariants: { size: 'md' },
});

export type Placement = 'top' | 'bottom' | 'left' | 'right';

export interface TooltipProps {
  content: ReactNode;
  placement?: Placement;
  /** Gets the trigger props: spread them on the element that shows the tip. */
  children: (trigger: HTMLAttributes<HTMLElement>) => ReactNode;
}

/** A short label shown on hover / focus (icon buttons, truncated text). */
export function Tooltip({ content, placement = 'top', children }: TooltipProps) {
  const service = useMachine(tooltip.machine, {
    id: useId(),
    openDelay: 300,
    closeDelay: 0,
    positioning: { placement, gutter: 8 },
  });
  const api = tooltip.connect(service, normalizeProps);
  const s = tooltipRecipe({ size: 'sm' });
  return (
    <>
      {children(api.getTriggerProps())}
      {api.open && (
        <Portal>
          <div {...api.getPositionerProps()} className={s.positioner}>
            <div {...api.getContentProps()} className={s.content}>
              {content}
            </div>
          </div>
        </Portal>
      )}
    </>
  );
}
