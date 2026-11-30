import type { ReactNode } from "react";

import { cva } from "../../styled-system/css/index.js";

const badgeStyle = cva({
  base: {
    display: "inline-flex",
    alignItems: "center",
    flexShrink: 0,
    paddingInline: "padding.compact",
    rounded: "pill",
    whiteSpace: "nowrap",
    fontVariantNumeric: "tabular-nums",
  },
  variants: {
    tone: {
      neutral: { bg: "bg.secondary.default", color: "fg.onSecondary.default" },
      info: { bg: "bg.info.subtle", color: "bg.info.default" },
    },
    size: {
      xs: { textStyle: "detail" },
      sm: { textStyle: "body.s" },
    },
  },
  defaultVariants: { tone: "neutral", size: "xs" },
});

export function Badge(props: {
  tone?: "neutral" | "info";
  size?: "xs" | "sm";
  children: ReactNode;
}) {
  return (
    <span className={badgeStyle({ tone: props.tone, size: props.size })}>{props.children}</span>
  );
}
