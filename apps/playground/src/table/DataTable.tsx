import { useEngineTable } from "@grid-engine/adapter-tanstack-table/react";
import { useEngineGrid } from "@grid-engine/adapter-tanstack-virtual/react";
import type { RowId } from "@grid-engine/core";
import { createGridEngine } from "@grid-engine/core";
import { useGridEngine } from "@grid-engine/react";
import type { ExpandedState } from "@tanstack/react-table";
import type { Range, Virtualizer } from "@tanstack/react-virtual";
import type { ReactNode } from "react";
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { css, cx } from "../../styled-system/css/index.js";
import type { Config } from "../App";
import type { Trade } from "../data/trades";
import { getTrades } from "../data/trades";
import { Checkbox } from "../ui/checkbox";
import { ColumnMenu } from "./column-menu";
import type { Features } from "./columns";
import { columns, features, initialPinning } from "./columns";
import { FilterCell } from "./filter-cell";
import type { Drag, Region } from "./header-cell";
import { BodyRow } from "./body-row";
import { HeaderCell, reorderTo, startPointerTracking } from "./header-cell";
import type { LaneLayout } from "./lanes";
import { Lanes } from "./lanes";
import { useWidth, useLiveUpdates } from "./hooks";
import { StatusBar } from "./status-bar";
import { Toolbar } from "./toolbar";
import type { Placed, Selection, Table } from "./types";
import { shared } from "./styles";
import {
  FILTER_HEIGHT,
  GROUP_HEIGHT,
  GUTTER,
  HEADER_HEIGHT,
  NO_SELECTION,
  ROW_HEIGHT,
  TOP,
} from "./types";

/** Rows rendered past the viewport in the direction of scrolling, and behind it. */
const LEAD = 32;
const TRAIL = 4;

/**
 * The compositor scrolls ahead of rendering, so a fast scroll shows rows that React has not
 * rendered yet unless they were rendered in advance. Rendering them on both sides would double the
 * rows painted every frame; only the side being scrolled towards needs them.
 */
function leadingRange(range: Range, backward: boolean): number[] {
  const start = Math.max(0, range.startIndex - (backward ? LEAD : TRAIL));
  const end = Math.min(range.count - 1, range.endIndex + (backward ? TRAIL : LEAD));
  return Array.from({ length: Math.max(0, end - start + 1) }, (_, i) => start + i);
}

const s = {
  frame: css({
    flex: "1",
    display: "flex",
    flexDirection: "column",
    minHeight: "0",
    margin: "padding.surface",
    rounded: "surface",
    borderWidth: "divider",
    borderStyle: "solid",
    borderColor: "border.neutral.default",
    bg: "bg.raised.default",
    overflow: "hidden",
  }),
  viewport: css({ flex: "1", overflow: "auto", position: "relative", contain: "strict" }),
  header: css({
    position: "sticky",
    top: "0",
    zIndex: "3",
    bg: "bg.neutral.subtle",
    borderBlockStartWidth: "divider",
    borderBlockStartStyle: "solid",
    borderBlockStartColor: "border.neutral.default",
    borderBlockEndWidth: "divider",
    borderBlockEndStyle: "solid",
    borderBlockEndColor: "border.neutral.default",
  }),
  line: css({ display: "flex" }),
  groupCell: css({
    justifyContent: "center",
    cursor: "grab",
    userSelect: "none",
    "&[data-dragging]": { bg: "bg.primary.subtle", color: "fg.neutral.default" },
    fontWeight: "medium",
    color: "fg.neutral.muted",
    borderBlockEndWidth: "divider",
    borderBlockEndStyle: "solid",
    borderBlockEndColor: "border.neutral.muted",
  }),
  headerLine: css({ bg: "inherit" }),
  // A zero-height layer stuck to the viewport's left edge: the edge shadows are drawn once for the
  // whole height instead of once per row, and only while columns are scrolled underneath.
  placeholder: css({
    position: "sticky",
    height: "[100dvh]",
    backgroundSize: "[100% 72px]",
    pointerEvents: "none",
  }),
  edges: css({ position: "sticky", insetInlineStart: "0", zIndex: "4", height: "0" }),
  edge: css({
    position: "absolute",
    top: "0",
    width: "[8px]",
    pointerEvents: "none",
    opacity: "0",
    transitionProperty: "opacity",
    transitionDuration: "fast",
  }),
  edgeLeft: css({
    bgGradient: "to-r",
    gradientFrom: "[rgb(0 0 0 / 0.12)]",
    gradientTo: "transparent",
    "[data-scrolled-left] &": { opacity: "1" },
  }),
  edgeRight: css({
    bgGradient: "to-l",
    gradientFrom: "[rgb(0 0 0 / 0.12)]",
    gradientTo: "transparent",
    "[data-scrolled-right] &": { opacity: "1" },
  }),
  filterLine: css({
    borderBlockStartWidth: "divider",
    borderBlockStartStyle: "solid",
    borderBlockStartColor: "border.neutral.muted",
  }),
};

// The browser scrolls before React renders the rows that come into view; on a fast wheel that is
// a whole viewport. Painting the row stripes and dividers under the rows makes that gap look like
// rows still filling in rather than blank space. The tile is two rows tall (see `placeholder`).
const ROW_PATTERN = `linear-gradient(to bottom,
  var(--colors-bg-raised-default) 0 ${ROW_HEIGHT - 1}px,
  var(--colors-border-neutral-muted) ${ROW_HEIGHT - 1}px ${ROW_HEIGHT}px,
  var(--colors-bg-neutral-subtle) ${ROW_HEIGHT}px ${2 * ROW_HEIGHT - 1}px,
  var(--colors-border-neutral-muted) ${2 * ROW_HEIGHT - 1}px ${2 * ROW_HEIGHT}px)`;

export function DataTable({ config }: { config: Config }) {
  const engine = useGridEngine(
    () =>
      createGridEngine<Trade>({
        data: getTrades(config.rows),
        execution: config.worker
          ? {
              worker: () =>
                new Worker(new URL("./engine.worker.ts", import.meta.url), { type: "module" }),
            }
          : {},
      }),
    { destroyOnUnmount: true },
  );
  const table = useEngineTable<Features, Trade>(engine, {
    features,
    columns,
    initialState: { columnPinning: initialPinning },
  });
  const state = table.store.state;

  const scrollRef = useRef<HTMLDivElement>(null);
  const viewportWidth = useWidth(scrollRef);
  // Read by the range extractor while the virtualizer computes, so it sees the current direction.
  const rows = useRef<Virtualizer<HTMLDivElement, Element> | null>(null);
  const { rowVirtualizer, window } = useEngineGrid<Trade, HTMLDivElement>(engine, {
    getScrollElement: () => scrollRef.current,
    rows: {
      estimateSize: ROW_HEIGHT,
      rangeExtractor: (range) => leadingRange(range, rows.current?.scrollDirection === "backward"),
    },
    columns: { overscan: 3 },
  });
  useLayoutEffect(() => {
    rows.current = rowVirtualizer;
  }, [rowVirtualizer]);

  const [live, setLive] = useState(false);
  const [editing, setEditing] = useState<{ rowId: RowId; columnId: string } | null>(null);
  const [dragging, setDragging] = useState<Drag | null>(null);
  const [menu, setMenu] = useState<{ columnId: string; rect: DOMRect } | null>(null);
  // Selecting every row must not create a million entries, so "all" is a flag with exceptions.
  const [selection, setSelection] = useState<Selection>(NO_SELECTION);
  useLiveUpdates(engine, live);

  const isSelected = (id: RowId) => selection.all !== selection.ids.has(id);
  const rootCount = engine.access.rows.getRootCount();
  const selectedCount = selection.all ? rootCount - selection.ids.size : selection.ids.size;
  // Stable callbacks, so memoized rows are not re-rendered for new function identities.
  const toggleRow = useCallback(
    (id: RowId) =>
      setSelection((old) => {
        const ids = new Set(old.ids);
        if (ids.has(id)) ids.delete(id);
        else ids.add(id);
        return { all: old.all, ids };
      }),
    [],
  );
  // TanStack returns a new table object whenever its options change, which is every render; rows
  // reach it through a ref so their callback stays the same.
  const tableRef = useRef(table);
  useLayoutEffect(() => {
    tableRef.current = table;
  });
  const toggleExpanded = useCallback(
    (id: string) =>
      tableRef.current.setExpanded((old: ExpandedState) => {
        const current = old === true ? {} : old;
        return { ...current, [id]: !current[id] };
      }),
    [],
  );
  const startEditing = useCallback(
    (rowId: RowId, columnId: string) => setEditing({ rowId, columnId }),
    [],
  );
  const stopEditing = useCallback(() => setEditing(null), []);
  const openMenu = useCallback(
    (columnId: string, rect: DOMRect) => setMenu({ columnId, rect }),
    [],
  );
  const closeMenu = useCallback(() => setMenu(null), []);
  const clearSelection = useCallback(() => setSelection(NO_SELECTION), []);

  const leftWidth = engine.access.columns.getRegion("left").totalSize;
  const rightWidth = engine.access.columns.getRegion("right").totalSize;
  const centerWidth = engine.access.columns.getRegion("center").totalSize;
  const totalWidth = GUTTER + leftWidth + centerWidth + rightWidth;

  // Pinned columns live in `position: sticky` lanes: the browser keeps them in place while
  // scrolling instead of React re-positioning them a frame late. Each x is relative to its lane.
  const lanes = {
    left: window.left.map((column) => ({ column, x: GUTTER + column.start })),
    center: window.center.map(({ item, column }) => ({ column, x: item.start - leftWidth })),
    right: window.right.map((column) => ({ column, x: column.start })),
  };
  const layout: LaneLayout = { ...lanes, leftWidth, centerWidth, rightWidth };
  const layoutKey = [lanes.left, lanes.center, lanes.right]
    .map((lane) => lane.map(({ column, x }) => `${column.id}@${x}+${column.size}`).join(" "))
    .join("|");
  const line = (
    gutter: ReactNode,
    render: (entries: Placed[], region: Region) => ReactNode,
    height: number,
  ) => <Lanes layout={layout} height={height} gutter={gutter} render={render} />;

  // Edge shadows follow the scroll position through data attributes, without a re-render. The
  // widths come from layout state React already has: reading scrollWidth here would force a
  // synchronous layout on every scroll frame.
  const markEdges = (el: HTMLElement) => {
    el.toggleAttribute("data-scrolled-left", el.scrollLeft > 0);
    el.toggleAttribute("data-scrolled-right", el.scrollLeft + viewportWidth < totalWidth - 1);
  };
  const onScroll = (event: React.UIEvent<HTMLDivElement>) => {
    markEdges(event.currentTarget);
    if (menu) setMenu(null);
  };
  useEffect(
    function syncEdges() {
      const el = scrollRef.current;
      if (!el) return;
      el.toggleAttribute("data-scrolled-left", el.scrollLeft > 0);
      el.toggleAttribute("data-scrolled-right", el.scrollLeft + viewportWidth < totalWidth - 1);
    },
    [totalWidth, viewportWidth],
  );

  // Header groups span runs of adjacent columns per lane, so pinning or reordering a column out
  // of its group splits the group label instead of stretching it over foreign columns.
  const groupLine = (t: Table) => {
    const spans = (entries: Placed[], region: Region) => {
      const out: { id: string; label: string; x: number; width: number; leaves: string[] }[] = [];
      for (const { column, x } of entries) {
        const parent = t.getColumn(column.id)?.parent;
        const last = out.at(-1);
        if (!parent) continue;
        if (last !== undefined && last.id === parent.id && last.x + last.width === x) {
          last.width += column.size;
          last.leaves.push(column.id);
        } else {
          out.push({
            id: parent.id,
            label: String(parent.columnDef.header ?? parent.id),
            x,
            width: column.size,
            leaves: [column.id],
          });
        }
      }
      return out.map((span) => (
        <div
          key={`${span.id}:${span.x}`}
          className={cx(shared.cell, s.groupCell)}
          style={{ left: span.x, width: span.width }}
          data-group-region={region}
          data-leaves={span.leaves.join(",")}
          data-dragging={
            dragging?.unit === "group" && dragging.ids[0] === span.leaves[0] ? "" : undefined
          }
          // Dragging a group header moves all of its columns in this region as one block.
          draggable
          onDragStart={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setDragImage(
              event.currentTarget,
              event.clientX - rect.left,
              event.clientY - rect.top,
            );
            startPointerTracking(event.clientX);
            setDragging({ unit: "group", ids: span.leaves, region });
          }}
          onDragEnd={() => setDragging(null)}
        >
          {span.label}
        </div>
      ));
    };
    return line(null, spans, GROUP_HEIGHT);
  };

  const headerChecked =
    selectedCount === 0 ? false : selectedCount === rootCount ? true : "indeterminate";

  return (
    <div className={s.frame}>
      <Toolbar
        table={table}
        state={state}
        live={live}
        onLive={setLive}
        selected={selectedCount}
        onClearSelection={clearSelection}
      />
      <div ref={scrollRef} className={s.viewport} onScroll={onScroll}>
        {/* `clip` keeps resize handles at the last edge from widening the scroll range (which would
            shift every sticky lane at the far end) without breaking sticky positioning. */}
        <div
          style={{
            width: totalWidth,
            height: window.totalHeight + TOP,
            position: "relative",
            overflow: "clip",
          }}
        >
          <div className={s.edges} style={{ width: Math.min(viewportWidth, totalWidth) }}>
            <div
              className={cx(s.edge, s.edgeLeft)}
              style={{ left: GUTTER + leftWidth, height: window.totalHeight + TOP }}
            />
            {rightWidth > 0 && (
              <div
                className={cx(s.edge, s.edgeRight)}
                style={{
                  left: Math.min(viewportWidth, totalWidth) - rightWidth - 8,
                  height: window.totalHeight + TOP,
                }}
              />
            )}
          </div>
          <div
            className={s.header}
            style={{ width: totalWidth }}
            onDragOver={(event) => {
              if (!dragging) return;
              event.preventDefault();
              reorderTo(table, state, dragging, event);
            }}
            onDrop={(event) => event.preventDefault()}
          >
            <div className={cx(s.line, s.headerLine)} style={{ height: GROUP_HEIGHT }}>
              {groupLine(table)}
            </div>
            <div className={cx(s.line, s.headerLine)} style={{ height: HEADER_HEIGHT }}>
              {line(
                <SelectAll checked={headerChecked} onChange={setSelection} />,
                (entries) =>
                  entries.map(({ column, x }) => (
                    <HeaderCell
                      key={column.id}
                      table={table}
                      state={state}
                      column={column}
                      x={x}
                      // The live view of the dragged column: its index follows each move.
                      dragging={dragging?.ids.includes(column.id) === true}
                      onDragging={setDragging}
                      onMenu={openMenu}
                    />
                  )),
                HEADER_HEIGHT,
              )}
            </div>
            <div
              className={cx(s.line, s.headerLine, s.filterLine)}
              style={{ height: FILTER_HEIGHT }}
            >
              {line(
                null,
                (entries) =>
                  entries.map(({ column, x }) => (
                    <FilterCell key={column.id} table={table} state={state} column={column} x={x} />
                  )),
                FILTER_HEIGHT,
              )}
            </div>
          </div>
          {/* Stays under the header, one viewport tall: Chrome does not paint a background on
              content as tall as a million rows. Rendered rows cover it. */}
          <div
            aria-hidden
            className={s.placeholder}
            style={{ top: TOP, backgroundImage: ROW_PATTERN }}
          />
          {window.rows.map(({ item, row }) => (
            <BodyRow
              key={item.key}
              engine={engine}
              row={row}
              index={item.index}
              start={item.start}
              width={totalWidth}
              layout={layout}
              layoutKey={layoutKey}
              selected={row.kind === "data" && isSelected(row.id)}
              editing={editing !== null && editing.rowId === row.id ? editing.columnId : null}
              dragged={dragging?.ids.join(",") ?? ""}
              onToggleRow={toggleRow}
              onEdit={startEditing}
              onDone={stopEditing}
              onToggleExpanded={toggleExpanded}
            />
          ))}
        </div>
      </div>
      <ColumnMenu table={table} state={state} menu={menu} onClose={closeMenu} />
      <StatusBar
        engine={engine}
        rendered={rowVirtualizer.getVirtualItems().length}
        columns={window.columns.length}
      />
    </div>
  );
}

/** The header checkbox; memoized because the table re-renders on every scroll frame. */
const SelectAll = memo(function SelectAll(props: {
  checked: boolean | "indeterminate";
  onChange: (selection: Selection) => void;
}) {
  return (
    <Checkbox
      aria-label="Select all rows"
      checked={props.checked}
      onCheckedChange={() =>
        props.onChange(props.checked === true ? NO_SELECTION : { all: true, ids: new Set() })
      }
    />
  );
});
