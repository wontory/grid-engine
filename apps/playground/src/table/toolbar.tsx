import { css } from "../../styled-system/css/index.js";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Icon, icons } from "../ui/icon";
import { TextInput } from "../ui/text-input";
import { Popover } from "../ui/popover";
import { Switch } from "../ui/switch";
import { infoOf, initialPinning } from "./columns";
import type { Rules } from "./rules";
import type { Table, TableState } from "./types";
import { memoIgnoringTable } from "./memo";

const s = {
  toolbar: css({
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "gap.related",
    paddingInline: "padding.surface",
    paddingBlock: "padding.control",
  }),
  search: css({ width: "[280px]", flex: "none" }),
  spacer: css({ flex: "1" }),
  panel: css({
    display: "flex",
    flexDirection: "column",
    gap: "gap.related",
    maxHeight: "[360px]",
    overflowY: "auto",
  }),
};

function ToolbarView(props: {
  table: Table;
  state: TableState;
  live: boolean;
  onLive: (live: boolean) => void;
  selected: number;
  onClearSelection: () => void;
  rules: Rules;
  onRules: (rules: Rules) => void;
}) {
  const { table, state } = props;
  const leafColumns = table.getAllLeafColumns();
  const groupable = leafColumns.filter((column) => infoOf(column.columnDef.meta)?.groupable);
  const hidden = Object.values(state.columnVisibility).filter((visible) => !visible).length;
  const viewChanged =
    state.sorting.length > 0 ||
    state.columnFilters.length > 0 ||
    state.grouping.length > 0 ||
    (typeof state.globalFilter === "string" && state.globalFilter !== "") ||
    state.columnOrder.length > 0 ||
    hidden > 0 ||
    Object.keys(state.columnSizing).length > 0;

  return (
    <div className={s.toolbar}>
      <div className={s.search}>
        <TextInput
          size="sm"
          type="search"
          placeholder="Search symbol, desk, side or trader"
          aria-label="Search"
          value={typeof state.globalFilter === "string" ? state.globalFilter : ""}
          onChange={(event) => table.setGlobalFilter(event.target.value)}
        />
      </div>
      <Popover
        title="Group rows"
        description="Groups nest in the order you pick them."
        trigger={
          <>
            <Icon icon={icons.group} />
            Group
            {state.grouping.length > 0 && <Badge>{state.grouping.length}</Badge>}
          </>
        }
      >
        <div className={s.panel}>
          {groupable.map((column) => {
            const level = state.grouping.indexOf(column.id);
            return (
              <Checkbox
                key={column.id}
                checked={level >= 0}
                onCheckedChange={(checked) =>
                  table.setGrouping(
                    checked
                      ? [...state.grouping, column.id]
                      : state.grouping.filter((id) => id !== column.id),
                  )
                }
              >
                {String(column.columnDef.header)}
                {level >= 0 && state.grouping.length > 1 ? ` · level ${level + 1}` : ""}
              </Checkbox>
            );
          })}
        </div>
      </Popover>
      <Popover
        title="Visible columns"
        trigger={
          <>
            <Icon icon={icons.columns} />
            Columns
            {hidden > 0 && <Badge>{hidden} hidden</Badge>}
          </>
        }
      >
        <div className={s.panel}>
          {leafColumns.map((column) => (
            <Checkbox
              key={column.id}
              checked={state.columnVisibility[column.id] !== false}
              onCheckedChange={(checked) =>
                table.setColumnVisibility((old: Record<string, boolean>) => ({
                  ...old,
                  [column.id]: checked,
                }))
              }
            >
              {String(column.columnDef.header)}
            </Checkbox>
          ))}
        </div>
      </Popover>
      <Popover
        title="Engine rules"
        description="Closures run on the main thread; registered functions (Qty range and sort, Desk sort, search) run in the worker."
        trigger={
          <>
            <Icon icon={icons.columns} />
            Rules
            {Object.values(props.rules).some(Boolean) && (
              <Badge>{Object.values(props.rules).filter(Boolean).length}</Badge>
            )}
          </>
        }
      >
        <div className={s.panel}>
          <Checkbox
            checked={props.rules.largeOrLoss}
            onCheckedChange={(checked) => props.onRules({ ...props.rules, largeOrLoss: checked })}
          >
            Large or loss (Qty ≥ 4,500 or PnL ≤ −9,000)
          </Checkbox>
          <Checkbox
            checked={props.rules.oddLotsLast}
            onCheckedChange={(checked) => props.onRules({ ...props.rules, oddLotsLast: checked })}
          >
            Odd lots last when sorting Qty (registered, worker)
          </Checkbox>
          <Checkbox
            checked={props.rules.inlineTrader}
            onCheckedChange={(checked) => props.onRules({ ...props.rules, inlineTrader: checked })}
          >
            Inline trader filter: starts with (main thread)
          </Checkbox>
        </div>
      </Popover>
      <Switch checked={props.live} onCheckedChange={props.onLive}>
        Live updates
      </Switch>
      <span className={s.spacer} />
      {props.selected > 0 && (
        <>
          <Badge tone="info" size="sm">
            {props.selected.toLocaleString()} selected
          </Badge>
          <Button onClick={props.onClearSelection}>Clear selection</Button>
        </>
      )}
      <Button
        disabled={!viewChanged}
        onClick={() => {
          table.setGlobalFilter("");
          table.setColumnFilters([]);
          table.setSorting([]);
          table.setGrouping([]);
          table.setColumnOrder([]);
          table.setColumnVisibility({});
          table.setColumnSizing({});
          table.setColumnPinning(initialPinning);
        }}
      >
        Reset view
      </Button>
    </div>
  );
}

export const Toolbar = memoIgnoringTable(ToolbarView);
