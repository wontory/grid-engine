import * as menu from "@zag-js/menu";
import { normalizeProps, Portal, useMachine } from "@zag-js/react";
import { Fragment, useId } from "react";

import { css } from "../../styled-system/css/index.js";
import { item, layer, overlay } from "./styles";

const s = {
  content: css(overlay, { paddingBlock: "padding.compact" }),
  item: css(item),
  label: css({
    paddingInline: "padding.control",
    paddingBlockStart: "padding.compact",
    textStyle: "detail",
    color: "fg.neutral.subtle",
  }),
  separator: css({
    marginBlock: "padding.compact",
    borderBlockStartWidth: "divider",
    borderStyle: "solid",
    borderColor: "border.neutral.muted",
  }),
};

export interface MenuGroup {
  label?: string;
  items: readonly { value: string; label: string; disabled?: boolean }[];
}

/**
 * A menu anchored to a rectangle rather than its own trigger, so one instance can serve many
 * buttons (every column header opens the same menu).
 */
export function Menu(props: {
  anchor: DOMRect | null;
  groups: readonly MenuGroup[];
  onSelect: (value: string) => void;
  onClose: () => void;
  "aria-label": string;
}) {
  const service = useMachine(menu.machine, {
    id: useId(),
    open: props.anchor !== null,
    onOpenChange: ({ open }) => {
      if (!open) props.onClose();
    },
    onSelect: ({ value }) => props.onSelect(value),
    positioning: { strategy: "fixed", placement: "bottom-end", getAnchorRect: () => props.anchor },
    "aria-label": props["aria-label"],
  });
  const api = menu.connect(service, normalizeProps);
  return (
    <Portal>
      <div {...api.getPositionerProps()} style={{ ...api.getPositionerProps().style, ...layer }}>
        <div {...api.getContentProps()} className={s.content}>
          {props.groups.map((group, index) => (
            <Fragment key={group.label ?? index}>
              {index > 0 && <hr {...api.getSeparatorProps()} className={s.separator} />}
              {group.label && <div className={s.label}>{group.label}</div>}
              {group.items.map((entry) => (
                <div
                  key={entry.value}
                  {...api.getItemProps({ value: entry.value, disabled: entry.disabled })}
                  className={s.item}
                >
                  {entry.label}
                </div>
              ))}
            </Fragment>
          ))}
        </div>
      </div>
    </Portal>
  );
}
