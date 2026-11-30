import type { ReactNode } from "react";

import { css, cx } from "../../styled-system/css/index.js";
import type { Region } from "./header-cell";
import type { Placed } from "./types";
import { GUTTER } from "./types";

const s = {
  lane: css({ position: "relative", flex: "none", bg: "inherit" }),
  laneLeft: css({
    position: "sticky",
    insetInlineStart: "0",
    zIndex: "2",
    // A stronger edge marks the pinned lane even when nothing is scrolled underneath. It is an
    // overlay centred on the boundary (not a border), so it is the same on both sides and does not
    // shift or overlap the cells.
    _after: {
      content: '""',
      position: "absolute",
      top: "0",
      bottom: "0",
      insetInlineEnd: "[-1px]",
      width: "[2px]",
      bg: "border.neutral.strong",
      pointerEvents: "none",
    },
  }),
  laneRight: css({
    position: "sticky",
    insetInlineEnd: "0",
    zIndex: "2",
    // A stronger edge marks the pinned lane even when nothing is scrolled underneath. It is an
    // overlay centred on the boundary (not a border), so it is the same on both sides and does not
    // shift or overlap the cells.
    _after: {
      content: '""',
      position: "absolute",
      top: "0",
      bottom: "0",
      insetInlineStart: "[-1px]",
      width: "[2px]",
      bg: "border.neutral.strong",
      pointerEvents: "none",
    },
  }),
  gutter: css({
    position: "absolute",
    top: "0",
    left: "0",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    height: "full",
    borderInlineEndWidth: "divider",
    borderInlineEndStyle: "solid",
    borderInlineEndColor: "border.neutral.muted",
  }),
};

export interface LaneLayout {
  left: Placed[];
  center: Placed[];
  right: Placed[];
  leftWidth: number;
  centerWidth: number;
  rightWidth: number;
}

/**
 * One line of the grid split into its three lanes. Pinned lanes are `position: sticky`, so the
 * browser keeps them in place while scrolling instead of React re-positioning them a frame late.
 */
export function Lanes(props: {
  layout: LaneLayout;
  height: number;
  gutter: ReactNode;
  render: (entries: Placed[], region: Region) => ReactNode;
}) {
  const { layout, height } = props;
  return (
    <>
      <div className={cx(s.lane, s.laneLeft)} style={{ width: GUTTER + layout.leftWidth, height }}>
        <div className={s.gutter} style={{ width: GUTTER }}>
          {props.gutter}
        </div>
        {props.render(layout.left, "left")}
      </div>
      <div className={s.lane} style={{ width: layout.centerWidth, height }}>
        {props.render(layout.center, "center")}
      </div>
      {layout.rightWidth > 0 && (
        <div className={cx(s.lane, s.laneRight)} style={{ width: layout.rightWidth, height }}>
          {props.render(layout.right, "right")}
        </div>
      )}
    </>
  );
}
