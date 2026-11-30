import * as checkbox from "@zag-js/checkbox";
import { normalizeProps, useMachine } from "@zag-js/react";
import type { ReactNode } from "react";
import { useId } from "react";

import { css } from "../../styled-system/css/index.js";
import { Icon, icons } from "./icon";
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
  control: css({
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    width: "icon.sm",
    height: "icon.sm",
    rounded: "inset",
    borderWidth: "divider",
    borderStyle: "solid",
    borderColor: "border.neutral.strong",
    bg: "bg.raised.default",
    transitionProperty: "common",
    transitionDuration: "interaction",
    "&[data-hover]:not([data-state=checked], [data-state=indeterminate])": {
      borderColor: "fg.neutral.muted",
    },
    "&[data-state=checked], &[data-state=indeterminate]": {
      bg: "bg.primary.default",
      borderColor: "bg.primary.default",
      color: "fg.onPrimary.default",
    },
    "&[data-focus-visible]": focusRing,
    "& svg": { width: "fill", height: "fill" },
  }),
};

export interface CheckboxProps {
  checked: boolean | "indeterminate";
  onCheckedChange: (checked: boolean) => void;
  /** Visible label; without one, pass `aria-label`. */
  children?: ReactNode;
  "aria-label"?: string;
}

export function Checkbox(props: CheckboxProps) {
  const service = useMachine(checkbox.machine, {
    id: useId(),
    checked: props.checked,
    onCheckedChange: ({ checked }) => props.onCheckedChange(checked === true),
  });
  const api = checkbox.connect(service, normalizeProps);
  return (
    <label {...api.getRootProps()} className={s.root}>
      <span {...api.getControlProps()} className={s.control}>
        {api.indeterminate ? (
          <Icon icon={icons.minus} />
        ) : (
          api.checked && <Icon icon={icons.check} />
        )}
      </span>
      {props.children && <span {...api.getLabelProps()}>{props.children}</span>}
      <input {...api.getHiddenInputProps()} aria-label={props["aria-label"]} />
    </label>
  );
}

const visuallyHidden = css({
  position: "absolute",
  width: "[1px]",
  height: "[1px]",
  margin: "[-1px]",
  overflow: "hidden",
  clipPath: "inset(50%)",
  whiteSpace: "nowrap",
});

/**
 * The same look as `Checkbox`, built on a native input with no state machine. Meant for places that
 * render many at once and mount them while scrolling, such as one per grid row.
 */
export function RowCheckbox(props: {
  checked: boolean;
  onChange: () => void;
  "aria-label": string;
}) {
  return (
    <label className={s.root}>
      <input
        type="checkbox"
        className={visuallyHidden}
        checked={props.checked}
        onChange={props.onChange}
        aria-label={props["aria-label"]}
      />
      <span className={s.control} data-state={props.checked ? "checked" : "unchecked"}>
        {props.checked && <Icon icon={icons.check} />}
      </span>
    </label>
  );
}
