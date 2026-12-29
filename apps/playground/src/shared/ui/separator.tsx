import { css, cx, sva } from '#styled-system/css/index.js';

const separatorRecipe = sva({
  slots: ['root'],
  base: {
    root: {
      flexShrink: 0,
      alignSelf: 'stretch',
      borderStyle: 'solid',
      borderColor: 'border.neutral.default',
      borderWidth: 'none',
      borderBlockStartWidth: 'divider',
      _vertical: { borderBlockStartWidth: 'none', borderInlineStartWidth: 'divider' },
      _highContrast: { borderColor: 'system.canvasText' },
    },
  },
});

// The reset gives <hr> no height; a vertical one stretches with its row instead.
const reset = css({ margin: 'padding.none', '&[data-orientation=vertical]': { height: 'auto' } });

export interface SeparatorProps {
  orientation?: 'horizontal' | 'vertical';
  className?: string;
}

/** A thin rule between sections, or between the items of a bar when vertical. */
export function Separator({ orientation = 'horizontal', className }: SeparatorProps) {
  return (
    <hr
      aria-orientation={orientation}
      data-orientation={orientation}
      className={cx(separatorRecipe().root, reset, className)}
    />
  );
}
