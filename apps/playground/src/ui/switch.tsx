import { normalizeProps, useMachine } from "@zag-js/react";
import * as zagSwitch from "@zag-js/switch";
import type { ReactNode } from "react";
import { useId } from "react";

import { css } from "../../styled-system/css/index.js";
import { focusRing } from "./styles";

const s = {
  root: css({
    // Keeps zag's visually hidden input inside the label instead of the nearest scroll area.
    position: "relative",
    display: "inline-flex",
    alignItems: "center",
    gap: "gap.inline",
    textStyle: "label.s",
    cursor: "pointer",
  }),
  // Track and thumb sizes: the thumb is inset evenly and travels the rest of the track.
  control: css({
    "--switch-width": "sizes.control.sm",
    "--switch-height": "sizes.icon.sm",
    "--switch-thumb": "calc(var(--switch-height) - token(spacing.padding.compact))",
    "--switch-inset": "calc((var(--switch-height) - var(--switch-thumb)) / 2)",
    "--switch-travel": "calc(var(--switch-width) - var(--switch-thumb) - 2 * var(--switch-inset))",
    display: "inline-flex",
    alignItems: "center",
    flexShrink: 0,
    width: "var(--switch-width)",
    height: "var(--switch-height)",
    paddingInline: "var(--switch-inset)",
    rounded: "pill",
    bg: "border.neutral.strong",
    transitionProperty: "colors",
    transitionDuration: "interaction",
    "&[data-hover]:not([data-state=checked])": { bg: "fg.neutral.subtle" },
    "&[data-state=checked]": { bg: "bg.primary.default" },
    "&[data-focus-visible]": focusRing,
  }),
  thumb: css({
    display: "block",
    flexShrink: 0,
    width: "var(--switch-thumb)",
    height: "var(--switch-thumb)",
    rounded: "pill",
    bg: "bg.raised.default",
    boxShadow: "raised",
    transitionProperty: "transform",
    transitionDuration: "interaction",
    "&[data-state=checked]": { transform: "translateX(var(--switch-travel))" },
  }),
};

export function Switch(props: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  const service = useMachine(zagSwitch.machine, {
    id: useId(),
    checked: props.checked,
    onCheckedChange: ({ checked }) => props.onCheckedChange(checked),
  });
  const api = zagSwitch.connect(service, normalizeProps);
  return (
    <label {...api.getRootProps()} className={s.root}>
      <span {...api.getControlProps()} className={s.control}>
        <span {...api.getThumbProps()} className={s.thumb} />
      </span>
      <span {...api.getLabelProps()}>{props.children}</span>
      <input {...api.getHiddenInputProps()} />
    </label>
  );
}
