import { normalizeProps, Portal, useMachine } from "@zag-js/react";
import * as select from "@zag-js/select";
import { useId, useMemo } from "react";

import { css, cx } from "../../styled-system/css/index.js";
import { Icon, icons } from "./icon";
import type { Size } from "./styles";
import { field, fieldSize, item, layer, overlay } from "./styles";

const s = {
  trigger: css({ justifyContent: "space-between", gap: "gap.inline", textAlign: "start" }),
  value: css({ flex: "1", minWidth: "0", overflow: "hidden", textOverflow: "ellipsis" }),
  indicator: css({ display: "inline-flex", color: "fg.neutral.muted" }),
  content: css(overlay, {
    paddingBlock: "padding.compact",
    maxHeight: "[320px]",
    overflowY: "auto",
  }),
  item: css(item, {
    justifyContent: "space-between",
    "&[data-state=checked]": { color: "fg.primary.default" },
  }),
  sizes: { xs: css(field, fieldSize.xs), sm: css(field, fieldSize.sm) },
};

export interface SelectOption {
  value: string;
  label: string;
}

export function Select(props: {
  options: readonly SelectOption[];
  value: string;
  onValueChange: (value: string) => void;
  "aria-label": string;
  size?: Size;
}) {
  const collection = useMemo(
    () =>
      select.collection({
        items: [...props.options],
        itemToValue: (o) => o.value,
        itemToString: (o) => o.label,
      }),
    [props.options],
  );
  const service = useMachine(select.machine, {
    id: useId(),
    collection,
    value: [props.value],
    onValueChange: ({ value }) => props.onValueChange(value[0] ?? ""),
    positioning: { strategy: "fixed", sameWidth: true, gutter: 4 },
  });
  const api = select.connect(service, normalizeProps);
  return (
    <div {...api.getRootProps()}>
      <button
        {...api.getTriggerProps()}
        aria-label={props["aria-label"]}
        className={cx(s.sizes[props.size ?? "sm"], s.trigger)}
      >
        <span className={s.value}>{api.valueAsString}</span>
        <span className={s.indicator}>
          <Icon icon={icons.chevronDown} />
        </span>
      </button>
      <Portal>
        <div {...api.getPositionerProps()} style={{ ...api.getPositionerProps().style, ...layer }}>
          <ul {...api.getContentProps()} className={s.content}>
            {props.options.map((option) => (
              <li key={option.value} {...api.getItemProps({ item: option })} className={s.item}>
                {option.label}
                {api.value.includes(option.value) && <Icon icon={icons.check} />}
              </li>
            ))}
          </ul>
        </div>
      </Portal>
      <select {...api.getHiddenSelectProps()} />
    </div>
  );
}
