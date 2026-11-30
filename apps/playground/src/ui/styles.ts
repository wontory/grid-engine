import type { SystemStyleObject } from "../../styled-system/types/index.js";

export type Size = "xs" | "sm";

export const focusRing: SystemStyleObject = {
  outlineStyle: "solid",
  outlineWidth: "focus",
  outlineOffset: "padding.compact",
  outlineColor: "border.focus.default",
};

/** Text-field look, shared by Input and the Select trigger. */
export const field: SystemStyleObject = {
  display: "flex",
  alignItems: "center",
  width: "fill",
  minWidth: "0",
  rounded: "control",
  borderWidth: "divider",
  borderStyle: "solid",
  borderColor: "border.neutral.default",
  bg: "bg.raised.default",
  color: "fg.neutral.default",
  transitionProperty: "colors",
  transitionDuration: "interaction",
  transitionTimingFunction: "interaction",
  _placeholder: { color: "fg.neutral.subtle" },
  _hover: { borderColor: "bg.primary.default" },
  "&:focus-visible, &[data-state=open]": {
    borderColor: "border.focus.default",
    outlineStyle: "solid",
    outlineWidth: "divider",
    outlineColor: "border.focus.default",
  },
};

export const fieldSize: Record<Size, SystemStyleObject> = {
  xs: { minHeight: "control.xs", paddingInline: "padding.compact", textStyle: "detail" },
  sm: { minHeight: "control.sm", paddingInline: "padding.control", textStyle: "body.m" },
};

/** Floating surface of menus, select lists and popovers. */
export const overlay: SystemStyleObject = {
  layerStyle: "reveal",
  display: "flex",
  flexDirection: "column",
  minWidth: "surface.overlayMin",
  maxWidth: "surface.overlayMax",
  rounded: "overlay",
  borderWidth: "divider",
  borderStyle: "solid",
  borderColor: "border.neutral.subtle",
  bg: "bg.overlay.default",
  color: "fg.neutral.default",
  boxShadow: "overlay",
  outline: "none",
};

/** A row in a menu or select list. */
export const item: SystemStyleObject = {
  display: "flex",
  alignItems: "center",
  gap: "gap.inline",
  minHeight: "control.xs",
  paddingInline: "padding.control",
  textStyle: "detail",
  cursor: "default",
  userSelect: "none",
  "& svg": { width: "icon.sm", height: "icon.sm", flexShrink: 0 },
  _highlighted: { bg: "bg.secondary.default" },
  _disabled: { color: "fg.neutral.disabled", cursor: "not-allowed" },
};

/** Floating layers sit above the table's sticky header and pinned lanes. */
export const layer = { zIndex: 1000 };
