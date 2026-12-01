import type { GridEngine } from "@grid-engine/core";
import { memo } from "react";
import { useEngineQueryState, useEngineVersion } from "@grid-engine/react";

import { css } from "../../styled-system/css/index.js";
import type { Trade } from "../data/trades";

const s = {
  status: css({
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "gap.distinct",
    paddingInline: "padding.surface",
    paddingBlock: "padding.compact",
    borderBlockStartWidth: "divider",
    borderBlockStartStyle: "solid",
    borderBlockStartColor: "border.neutral.default",
    textStyle: "body.s",
    color: "fg.neutral.muted",
    "& > :last-child": { marginInlineStart: "auto" },
  }),
};

/** Chromium's non-standard `performance.memory`, when available. */
function usedHeapMb(): number | undefined {
  if (!("memory" in performance)) return undefined;
  const { memory } = performance;
  if (typeof memory !== "object" || memory === null || !("usedJSHeapSize" in memory))
    return undefined;
  return typeof memory.usedJSHeapSize === "number"
    ? Math.round(memory.usedJSHeapSize / 1048576)
    : undefined;
}

function StatusBarView(props: { engine: GridEngine<Trade>; rendered: number; columns: number }) {
  const { engine } = props;
  useEngineVersion(engine);
  const query = useEngineQueryState(engine);
  const metrics = engine.getMetrics();
  const heap = usedHeapMb();
  return (
    <footer className={s.status}>
      <span>
        {engine.access.rows.getRootCount().toLocaleString()} of {engine.data.size.toLocaleString()}{" "}
        rows
      </span>
      <span>
        Rendered {props.rendered} rows × {props.columns} of {engine.access.columns.getCount()}{" "}
        columns
      </span>
      <span>
        {query.status === "running"
          ? `Running on ${query.location ?? "main"}…`
          : `${metrics.queries.lastTimings.total.toFixed(1)} ms on ${query.location ?? "main"} · ${metrics.queries.lastStrategy}`}
      </span>
      {heap !== undefined && <span>JS heap {heap} MB</span>}
      <span>Double-click a value to edit</span>
    </footer>
  );
}

export const StatusBar = memo(StatusBarView);
