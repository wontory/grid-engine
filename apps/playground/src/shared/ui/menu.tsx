import * as menu from '@zag-js/menu';
import { normalizeProps, Portal, useMachine } from '@zag-js/react';
import { Fragment, useId } from 'react';

import { sva } from '#styled-system/css/index.js';

const menuRecipe = sva({
  slots: [
    'arrow',
    'arrowTip',
    'content',
    'contextTrigger',
    'indicator',
    'item',
    'itemGroup',
    'itemGroupLabel',
    'itemIndicator',
    'itemText',
    'positioner',
    'separator',
    'trigger',
    'triggerItem',
    'checkboxItem',
    'radioItemGroup',
    'radioItem',
  ],
  base: {
    radioItem: {},
    radioItemGroup: {},
    checkboxItem: {},
    arrow: {
      '--arrow-size': 'sizes.icon.xs',
      '--arrow-background': 'colors.bg.overlay.default',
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
    content: {
      layerStyle: 'reveal',
      zIndex: 'calc(var(--layer-base, 1000) + var(--layer-index, 0))',
      display: 'flex',
      flexDirection: 'column',
      minWidth: 'surface.overlayMin',
      maxWidth: 'surface.overlayMax',
      maxHeight: 'var(--available-height)',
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
      outline: 'none',
    },
    contextTrigger: {
      display: 'inline-flex',
      minWidth: 'target.minimum',
      minHeight: 'target.minimum',
    },
    indicator: {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
      color: 'fg.neutral.muted',
      transitionProperty: 'common',
      transitionDuration: 'interaction',
      transitionTimingFunction: 'interaction',
      _open: { transform: 'rotate(180deg)' },
    },
    item: {
      display: 'flex',
      alignItems: 'center',
      gap: 'gap.related',
      minHeight: 'target.minimum',
      paddingInline: 'padding.control',
      paddingBlock: 'padding.compact',
      color: 'fg.neutral.default',
      cursor: 'default',
      userSelect: 'none',
      '& svg': { flexShrink: 0 },
      _checked: { color: 'fg.primary.default' },
      _highlighted: {
        bg: 'bg.secondary.default',
        color: 'fg.neutral.default',
        _checked: { color: 'fg.primary.default' },
        _highContrast: { bg: 'system.highlight', color: 'system.highlightText' },
      },
      _disabled: {
        color: 'fg.neutral.disabled',
        cursor: 'not-allowed',
        _highContrast: { color: 'system.grayText' },
      },
    },
    itemGroup: {
      display: 'flex',
      flexDirection: 'column',
    },
    itemGroupLabel: {
      paddingInline: 'padding.control',
      paddingBlockStart: 'padding.control',
      paddingBlockEnd: 'padding.compact',
      textStyle: 'detail',
      color: 'fg.neutral.subtle',
    },
    itemIndicator: {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
      color: 'fg.primary.default',
      pointerEvents: 'none',
      _disabled: {
        color: 'fg.neutral.disabled',
        _highContrast: { color: 'system.grayText' },
      },
    },
    itemText: {
      flex: '1',
      overflowWrap: 'anywhere',
    },
    positioner: {
      zIndex: 'calc(var(--layer-base, 1000) + var(--layer-index, 0))',
    },
    separator: {
      marginBlock: 'padding.compact',
      marginInline: 'padding.none',
      borderBlockStartWidth: 'divider',
      borderStyle: 'solid',
      borderColor: 'border.neutral.muted',
    },
    trigger: {},
    triggerItem: {
      display: 'flex',
      alignItems: 'center',
      gap: 'gap.related',
      minHeight: 'target.minimum',
      paddingInline: 'padding.control',
      paddingBlock: 'padding.compact',
      color: 'fg.neutral.default',
      cursor: 'default',
      userSelect: 'none',
      '& svg': { flexShrink: 0 },
      _checked: { color: 'fg.primary.default' },
      _highlighted: {
        bg: 'bg.secondary.default',
        color: 'fg.neutral.default',
        _checked: { color: 'fg.primary.default' },
        _highContrast: { bg: 'system.highlight', color: 'system.highlightText' },
      },
      _disabled: {
        color: 'fg.neutral.disabled',
        cursor: 'not-allowed',
        _highContrast: { color: 'system.grayText' },
      },
    },
  },
  variants: {
    size: {
      xs: {
        item: {
          '& > svg': { width: 'icon.xs', height: 'icon.xs' },
          paddingBlock: 'padding.none',
          paddingInline: 'padding.compact',
          gap: 'gap.inline',
          textStyle: 'body.s',
        },
        triggerItem: {
          paddingBlock: 'padding.none',
          paddingInline: 'padding.compact',
          gap: 'gap.inline',
          textStyle: 'body.s',
        },
        itemGroupLabel: { paddingInline: 'padding.compact', textStyle: 'detail' },
        indicator: { '& svg': { width: 'icon.xs', height: 'icon.xs' } },
        itemIndicator: { '& svg': { width: 'icon.xs', height: 'icon.xs' } },
      },
      sm: {
        item: {
          '& > svg': { width: 'icon.sm', height: 'icon.sm' },
          minHeight: 'control.xs',
          paddingBlock: 'padding.none',
          textStyle: 'detail',
        },
        triggerItem: { minHeight: 'control.xs', paddingBlock: 'padding.none', textStyle: 'detail' },
        indicator: { '& svg': { width: 'icon.sm', height: 'icon.sm' } },
        itemIndicator: { '& svg': { width: 'icon.sm', height: 'icon.sm' } },
      },
      md: {
        item: {
          '& > svg': { width: 'icon.sm', height: 'icon.sm' },
          minHeight: 'control.sm',
          textStyle: 'body.m',
        },
        triggerItem: { minHeight: 'control.sm', textStyle: 'body.m' },
        indicator: { '& svg': { width: 'icon.sm', height: 'icon.sm' } },
        itemIndicator: { '& svg': { width: 'icon.sm', height: 'icon.sm' } },
      },
      lg: {
        item: {
          '& > svg': { width: 'icon.md', height: 'icon.md' },
          minHeight: 'control.md',
          paddingInline: 'padding.overlay',
          textStyle: 'body.m',
        },
        triggerItem: {
          minHeight: 'control.md',
          paddingInline: 'padding.overlay',
          textStyle: 'body.m',
        },
        itemGroupLabel: { paddingInline: 'padding.overlay' },
        indicator: { '& svg': { width: 'icon.md', height: 'icon.md' } },
        itemIndicator: { '& svg': { width: 'icon.md', height: 'icon.md' } },
      },
      xl: {
        item: {
          '& > svg': { width: 'icon.lg', height: 'icon.lg' },
          minHeight: 'control.lg',
          paddingInline: 'padding.surface',
          textStyle: 'title.s',
        },
        triggerItem: {
          minHeight: 'control.lg',
          paddingInline: 'padding.surface',
          textStyle: 'title.s',
        },
        itemGroupLabel: { paddingInline: 'padding.surface', textStyle: 'body.m' },
        indicator: { '& svg': { width: 'icon.lg', height: 'icon.lg' } },
        itemIndicator: { '& svg': { width: 'icon.lg', height: 'icon.lg' } },
      },
    },
  },
  defaultVariants: { size: 'md' },
});

export interface MenuGroup {
  label?: string;
  items: readonly { value: string; label: string; disabled?: boolean }[];
}

export interface MenuProps {
  /** The menu is open while this is set. */
  anchor: DOMRect | undefined;
  groups: readonly MenuGroup[];
  onSelect: (value: string) => void;
  onClose: () => void;
  'aria-label': string;
}

/**
 * A menu anchored to a rectangle rather than its own trigger, so one instance can serve many
 * buttons (every column header opens the same menu).
 */
export function Menu({ anchor, groups, onSelect, onClose, 'aria-label': ariaLabel }: MenuProps) {
  const service = useMachine(menu.machine, {
    id: useId(),
    open: anchor !== undefined,
    onOpenChange: ({ open }) => {
      if (!open) onClose();
    },
    onSelect: ({ value }) => onSelect(value),
    positioning: {
      strategy: 'fixed',
      placement: 'bottom-end',
      getAnchorRect: () => anchor ?? null,
    },
    'aria-label': ariaLabel,
  });
  const api = menu.connect(service, normalizeProps);
  const s = menuRecipe({ size: 'sm' });
  return (
    <Portal>
      <div {...api.getPositionerProps()} className={s.positioner}>
        <div {...api.getContentProps()} className={s.content}>
          {groups.map((group, index) => (
            <Fragment key={group.label ?? index}>
              {index > 0 && <hr {...api.getSeparatorProps()} className={s.separator} />}
              <div {...api.getItemGroupProps({ id: String(index) })} className={s.itemGroup}>
                {group.label && (
                  <div
                    {...api.getItemGroupLabelProps({ htmlFor: String(index) })}
                    className={s.itemGroupLabel}
                  >
                    {group.label}
                  </div>
                )}
                {group.items.map((entry) => (
                  <div
                    key={entry.value}
                    {...api.getItemProps({ value: entry.value, disabled: entry.disabled })}
                    className={s.item}
                  >
                    {entry.label}
                  </div>
                ))}
              </div>
            </Fragment>
          ))}
        </div>
      </div>
    </Portal>
  );
}
