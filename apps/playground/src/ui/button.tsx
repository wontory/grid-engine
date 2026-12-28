import type { ButtonHTMLAttributes } from "react";

import { cva, cx } from "../../styled-system/css/index.js";
import { focusRing } from "./styles";

export const buttonStyle = cva({
  base: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "gap.inline",
    flexShrink: 0,
    rounded: "control",
    borderWidth: "divider",
    borderStyle: "solid",
    borderColor: "bg.transparent.default",
    bg: "bg.transparent.default",
    color: "fg.neutral.default",
    whiteSpace: "nowrap",
    cursor: "pointer",
    userSelect: "none",
    transitionProperty: "common",
    transitionDuration: "interaction",
    transitionTimingFunction: "interaction",
    "& > svg": { flexShrink: 0 },
    "&:not(:disabled):hover": { bg: "bg.secondary.hover" },
    "&:not(:disabled):active": { transform: "scale(0.96)" },
    _focusVisible: focusRing,
    _disabled: { color: "fg.neutral.disabled", cursor: "not-allowed" },
  },
  variants: {
    variant: {
      outline: {
        bg: "bg.raised.default",
        borderColor: "border.neutral.default",
        "&:not(:disabled):hover": { borderColor: "border.neutral.strong" },
        _disabled: { bg: "bg.neutral.subtle", borderColor: "border.neutral.muted" },
      },
      ghost: {},
    },
    size: {
      xs: {
        minHeight: "control.xs",
        paddingInline: "padding.compact",
        textStyle: "body.s",
        "& > svg": { width: "icon.xs", height: "icon.xs" },
      },
      sm: {
        minHeight: "control.sm",
        paddingInline: "padding.control",
        textStyle: "body.m",
        "& > svg": { width: "icon.sm", height: "icon.sm" },
      },
    },
    iconOnly: {
      true: { paddingInline: "padding.none" },
    },
  },
  compoundVariants: [
    { iconOnly: true, size: "xs", css: { width: "control.xs", height: "control.xs" } },
    { iconOnly: true, size: "sm", css: { width: "control.sm", height: "control.sm" } },
  ],
  defaultVariants: { variant: "outline", size: "sm" },
});

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "outline" | "ghost";
  size?: "xs" | "sm";
  /** Square button holding only an icon; give it an `aria-label`. */
  iconOnly?: boolean;
}

export function Button({ variant, size, iconOnly, className, ...props }: ButtonProps) {
  return (
    <button
      type="button"
      {...props}
      className={cx(buttonStyle({ variant, size, iconOnly }), className)}
    />
  );
}
