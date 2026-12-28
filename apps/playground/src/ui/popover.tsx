import * as popover from "@zag-js/popover";
import { normalizeProps, Portal, useMachine } from "@zag-js/react";
import type { ReactNode } from "react";
import { useId } from "react";

import { sva } from "../../styled-system/css/index.js";
import type { ControlSize } from "./button";
import { buttonClass } from "./button";

const popoverRecipe = sva({
  slots: [
    "arrow",
    "arrowTip",
    "anchor",
    "trigger",
    "indicator",
    "positioner",
    "content",
    "title",
    "description",
    "closeTrigger",
  ],
  base: {
    arrow: {
      "--arrow-size": "sizes.icon.xs",
      "--arrow-background": "colors.bg.overlay.default",
    },
    arrowTip: {
      boxShadow: "overlay",
      clipPath: "polygon(-100% -100%, 200% -100%, -100% 200%)",
      borderStyle: "solid",
      borderColor: "border.neutral.subtle",
      borderWidth: "none",
      borderTopWidth: "divider",
      borderLeftWidth: "divider",
    },
    anchor: {
      display: "inline-flex",
    },
    trigger: { minWidth: "target.minimum" },
    indicator: {
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
      color: "fg.neutral.muted",
      transitionProperty: "common",
      transitionDuration: "interaction",
      transitionTimingFunction: "interaction",
      _open: { transform: "rotate(180deg)" },
    },
    positioner: {
      zIndex: "calc(var(--layer-base, 1000) + var(--layer-index, 0))",
    },
    content: {
      layerStyle: "reveal",
      zIndex: "calc(var(--layer-base, 1000) + var(--layer-index, 0))",
      position: "relative",
      display: "flex",
      flexDirection: "column",
      gap: "gap.related",
      minWidth: "surface.overlayMin",
      maxWidth: "surface.overlayMax",
      padding: "padding.surface",
      rounded: "panel",
      borderWidth: "divider",
      borderStyle: "solid",
      borderColor: "border.neutral.subtle",
      bg: "bg.overlay.default",
      color: "fg.neutral.default",
      boxShadow: "overlay",
      pointerEvents: "auto",
      _focusVisible: {
        outlineStyle: "solid",
        outlineWidth: "focus",
        outlineOffset: "padding.compact",
        outlineColor: "border.focus.default",
      },
    },
    title: {
      margin: "padding.none",
      paddingInlineEnd: "rhythm.normal",
      textStyle: "title.s",
      textWrap: "balance",
      color: "fg.neutral.default",
    },
    description: {
      margin: "padding.none",
      textStyle: "body.m",
      color: "fg.neutral.muted",
    },
    closeTrigger: {
      position: "absolute",
      insetBlockStart: "padding.overlay",
      insetInlineEnd: "padding.overlay",
    },
  },
  variants: {
    size: {
      xs: {
        content: { padding: "padding.control", gap: "padding.compact" },
        title: { textStyle: "title.xs" },
        description: { textStyle: "detail" },
        indicator: { "& svg": { width: "icon.xs", height: "icon.xs" } },
        closeTrigger: { insetBlockStart: "padding.compact", insetInlineEnd: "padding.compact" },
      },
      sm: {
        content: { padding: "padding.overlay", gap: "gap.inline" },
        title: { textStyle: "title.xs" },
        description: { textStyle: "detail" },
        indicator: { "& svg": { width: "icon.sm", height: "icon.sm" } },
        closeTrigger: { insetBlockStart: "padding.control", insetInlineEnd: "padding.control" },
      },
      md: {
        content: { padding: "padding.surface", gap: "gap.related" },
        indicator: { "& svg": { width: "icon.sm", height: "icon.sm" } },
      },
      lg: {
        content: { padding: "rhythm.normal", gap: "rhythm.tight" },
        indicator: { "& svg": { width: "icon.md", height: "icon.md" } },
        closeTrigger: { insetBlockStart: "padding.surface", insetInlineEnd: "padding.surface" },
        arrow: { "--arrow-size": "sizes.icon.sm" },
      },
      xl: {
        content: { padding: "gap.section", gap: "gap.distinct" },
        title: { textStyle: "title.m" },
        indicator: { "& svg": { width: "icon.lg", height: "icon.lg" } },
        closeTrigger: { insetBlockStart: "rhythm.normal", insetInlineEnd: "rhythm.normal" },
        arrow: { "--arrow-size": "sizes.icon.sm" },
      },
    },
  },
  defaultVariants: { size: "md" },
});

/** A titled panel opened by an outline button. */
export function Popover({
  size = "sm",
  ...props
}: {
  trigger: ReactNode;
  title: string;
  description?: string;
  children: ReactNode;
  size?: ControlSize;
}) {
  const service = useMachine(popover.machine, {
    id: useId(),
    positioning: { placement: "bottom-start" },
  });
  const api = popover.connect(service, normalizeProps);
  const s = popoverRecipe({ size });
  return (
    <>
      <button {...api.getTriggerProps()} className={buttonClass("outline", "neutral", size)}>
        {props.trigger}
      </button>
      <Portal>
        <div {...api.getPositionerProps()} className={s.positioner}>
          <div {...api.getContentProps()} className={s.content}>
            <div {...api.getTitleProps()} className={s.title}>
              {props.title}
            </div>
            {props.description && (
              <div {...api.getDescriptionProps()} className={s.description}>
                {props.description}
              </div>
            )}
            {props.children}
          </div>
        </div>
      </Portal>
    </>
  );
}
