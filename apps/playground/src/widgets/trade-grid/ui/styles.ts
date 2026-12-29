import { css } from '#styled-system/css/index.js';

/** Cell styles shared by the header, filter and body cells. */
export const shared = {
  cell: css({
    position: 'absolute',
    top: '0',
    display: 'flex',
    alignItems: 'center',
    height: 'fill',
    paddingInline: 'padding.control',
    // Not `hidden`: that would make the cell a scroll container and trap sticky content in it.
    overflow: 'clip',
    whiteSpace: 'nowrap',
    textOverflow: 'ellipsis',
    borderInlineEndWidth: 'divider',
    borderInlineEndStyle: 'solid',
    borderInlineEndColor: 'border.neutral.muted',
  }),
  filter: css({ gap: 'gap.inline', paddingInline: 'padding.compact' }),
};
