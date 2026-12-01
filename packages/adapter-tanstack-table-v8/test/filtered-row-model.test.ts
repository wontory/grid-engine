import { createGridEngine } from "@grid-engine/core";
import type {
  ColumnDef,
  FilterFn,
  SortingFn,
  TableOptionsResolved,
  TableState,
  Updater,
} from "@tanstack/table-core";
import {
  createTable,
  functionalUpdate,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
} from "@tanstack/table-core";
import { describe, expect, it } from "vitest";

import { createDefaultRowComparator, engineFilteredRowModel } from "../src";
import type { EngineFilteredRowModelOptions } from "../src";

interface Person {
  id: string;
  name: string;
  team: string;
  age: number | undefined;
  pinned: boolean;
}

const people: Person[] = [
  { id: "a", name: "Ann", team: "red", age: 31, pinned: false },
  { id: "b", name: "Bob", team: "blue", age: 25, pinned: true },
  { id: "c", name: "Cid", team: "red", age: undefined, pinned: false },
  { id: "d", name: "Dee", team: "blue", age: 40, pinned: false },
  { id: "e", name: "Eve", team: "red", age: 25, pinned: false },
];

const atLeast: FilterFn<Person> = (row, columnId, value: number) =>
  (row.getValue<number | undefined>(columnId) ?? -1) >= value;
atLeast.resolveFilterValue = (value) => Number(value);

const startsWith: FilterFn<Person> = (row, columnId, value: { prefix: string }) =>
  String(row.getValue(columnId)).toLowerCase().startsWith(value.prefix);

const byLength: SortingFn<Person> = (rowA, rowB, columnId) =>
  String(rowA.getValue(columnId)).length - String(rowB.getValue(columnId)).length;

const baseColumns: ColumnDef<Person>[] = [
  { accessorKey: "name" },
  { accessorKey: "team" },
  { accessorKey: "age", filterFn: atLeast },
];

type Extra = Partial<TableOptionsResolved<Person>>;

/** Vanilla v8 table with self-managed state and the engine in the filtered row model slot. */
function setup(
  input: {
    data?: Person[];
    columns?: ColumnDef<Person>[];
    extra?: Extra;
    rowModel?: EngineFilteredRowModelOptions<Person>;
  } = {},
) {
  const engine = createGridEngine<Person>({
    getRowId: (row) => row.id,
    execution: { mode: "sync" },
  });
  const filteredRowModel = engineFilteredRowModel(engine, input.rowModel);
  let data = input.data ?? people;
  let state: Partial<TableState> = {};
  const options = () => ({
    data,
    columns: input.columns ?? baseColumns,
    getRowId: (row: Person) => row.id,
    getCoreRowModel: getCoreRowModel<Person>(),
    getFilteredRowModel: filteredRowModel,
    ...input.extra,
    state,
    renderFallbackValue: null,
    onStateChange: (updater: Updater<TableState>) => {
      state = functionalUpdate(updater, table.getState());
      table.setOptions((previous) => ({ ...previous, ...options() }));
    },
  });
  const table = createTable<Person>(options());
  state = table.initialState;
  const refresh = () => table.setOptions((previous) => ({ ...previous, ...options() }));
  refresh();
  const setData = (next: Person[]) => {
    data = next;
    refresh();
  };
  const ids = () => table.getRowModel().rows.map((row) => row.id);
  return { engine, table, ids, setData, refresh };
}

describe("engineFilteredRowModel (v8)", () => {
  it("filters with a function filterFn and resolveFilterValue", () => {
    const { table, ids } = setup();
    table.setColumnFilters([{ id: "age", value: "30" }]);
    expect(ids()).toEqual(["a", "d"]);
    table.setColumnFilters([
      { id: "age", value: "25" },
      { id: "team", value: "red" },
    ]);
    expect(ids()).toEqual(["a", "e"]);
  });

  it("applies a global filter object with a custom globalFilterFn on any column", () => {
    const { table, ids } = setup({ extra: { globalFilterFn: startsWith } });
    table.setGlobalFilter({ prefix: "b" });
    // "Bob" by name, "Dee" by team "blue".
    expect(ids()).toEqual(["b", "d"]);
    table.setGlobalFilter({ prefix: "r" });
    expect(ids()).toEqual(["a", "c", "e"]);
  });

  it("uses createRowFilter and refilters when filterDeps change", () => {
    const mode = { current: "or" };
    const { table, ids } = setup({
      rowModel: {
        createRowFilter: (t) => {
          const filters = t.getState().columnFilters;
          if (filters.length === 0) return null;
          return mode.current === "or"
            ? (row) => filters.some((f) => row.getValue(f.id) === f.value)
            : (row) => filters.every((f) => row.getValue(f.id) === f.value);
        },
        filterDeps: () => [mode.current],
      },
    });
    table.setColumnFilters([
      { id: "team", value: "blue" },
      { id: "name", value: "Ann" },
    ]);
    expect(ids()).toEqual(["a", "b", "d"]);
    mode.current = "and";
    expect(ids()).toEqual([]);
  });

  it("sorts with a function sortingFn, desc and invertSorting", () => {
    const data: Person[] = [
      { id: "1", name: "ccc", team: "x", age: 1, pinned: false },
      { id: "2", name: "a", team: "x", age: 2, pinned: false },
      { id: "3", name: "bb", team: "x", age: 3, pinned: false },
    ];
    const { table, ids } = setup({ data, columns: [{ accessorKey: "name", sortingFn: byLength }] });
    table.setSorting([{ id: "name", desc: false }]);
    expect(ids()).toEqual(["2", "3", "1"]);
    table.setSorting([{ id: "name", desc: true }]);
    expect(ids()).toEqual(["1", "3", "2"]);

    const inverted = setup({
      data,
      columns: [{ accessorKey: "name", sortingFn: byLength, invertSorting: true }],
    });
    inverted.table.setSorting([{ id: "name", desc: false }]);
    expect(inverted.ids()).toEqual(["1", "3", "2"]);
  });

  it("keeps undefined last in both directions with sortUndefined 'last'", () => {
    const { table, ids } = setup({
      columns: [{ accessorKey: "age", sortUndefined: "last", sortingFn: "basic" }],
    });
    table.setSorting([{ id: "age", desc: false }]);
    expect(ids().at(-1)).toBe("c");
    table.setSorting([{ id: "age", desc: true }]);
    expect(ids()).toEqual(["d", "a", "b", "e", "c"]);
  });

  it("flips a numeric sortUndefined with the direction", () => {
    const { table, ids } = setup({
      columns: [{ accessorKey: "age", sortUndefined: -1, sortingFn: "basic" }],
    });
    table.setSorting([{ id: "age", desc: false }]);
    expect(ids()[0]).toBe("c");
    table.setSorting([{ id: "age", desc: true }]);
    expect(ids().at(-1)).toBe("c");
  });

  it("breaks ties with the next sorting entry, then with the data order", () => {
    const { table, ids } = setup({
      columns: [
        { accessorKey: "team", sortingFn: "text" },
        { accessorKey: "age", sortingFn: "basic" },
      ],
    });
    table.setSorting([
      { id: "team", desc: false },
      { id: "age", desc: false },
    ]);
    expect(ids()).toEqual(["b", "d", "e", "a", "c"]);
    table.setSorting([{ id: "team", desc: true }]);
    expect(ids()).toEqual(["a", "c", "e", "b", "d"]);
  });

  it("resolves 'auto' sorting functions without reading its own row model", () => {
    const data = Array.from({ length: 30 }, (_, i) => ({
      id: String(i),
      name: `item${(i * 7) % 30}`,
      team: "x",
      age: i,
      pinned: false,
    }));
    const { table, ids } = setup({ data, columns: [{ accessorKey: "name" }] });
    table.setSorting([{ id: "name", desc: false }]);
    const names = table.getRowModel().rows.map((row) => row.original.name);
    expect(names.slice(0, 4)).toEqual(["item0", "item1", "item2", "item3"]);
    expect(ids()).toHaveLength(30);
  });

  it("uses createRowComparator to keep pinned rows last in either direction", () => {
    const { table, ids } = setup({
      columns: [{ accessorKey: "age", sortingFn: "basic" }],
      rowModel: {
        createRowComparator: (entry) => {
          const compare = createDefaultRowComparator(entry);
          return (rowA, rowB) =>
            rowA.original.pinned === rowB.original.pinned
              ? compare(rowA, rowB)
              : rowA.original.pinned
                ? 1
                : -1;
        },
      },
    });
    table.setSorting([{ id: "age", desc: false }]);
    expect(ids().at(-1)).toBe("b");
    table.setSorting([{ id: "age", desc: true }]);
    expect(ids().at(-1)).toBe("b");
  });

  it("keeps every row in the core row model and selection", () => {
    const { table, ids } = setup();
    table.getRow("c").toggleSelected(true);
    table.setColumnFilters([{ id: "team", value: "blue" }]);
    expect(ids()).toEqual(["b", "d"]);
    expect(table.getCoreRowModel().rows).toHaveLength(5);
    expect(table.getSelectedRowModel().rows.map((row) => row.id)).toEqual(["c"]);
  });

  it("re-evaluates only changed rows when row objects are reused", () => {
    const evaluated = new Set<string>();
    const counted: FilterFn<Person> = (row, columnId, value: number) => {
      evaluated.add(row.id);
      return (row.getValue<number | undefined>(columnId) ?? -1) >= value;
    };
    const { table, ids, setData } = setup({
      columns: [{ accessorKey: "name" }, { accessorKey: "age", filterFn: counted }],
    });
    table.setColumnFilters([{ id: "age", value: 25 }]);
    table.setSorting([{ id: "age", desc: false }]);
    expect(ids()).toEqual(["b", "e", "a", "d"]);
    evaluated.clear();
    setData(people.map((person) => (person.id === "d" ? { ...person, age: 26 } : person)));
    expect(ids()).toEqual(["b", "e", "d", "a"]);
    expect([...evaluated]).toEqual(["d"]);
  });

  it("matches TanStack's filtered and sorted row models", () => {
    let seed = 7;
    const random = () => {
      seed = (seed * 16_807) % 2_147_483_647;
      return seed / 2_147_483_647;
    };
    const teams = ["red", "blue", "green", "gold"];
    const data: Person[] = Array.from({ length: 300 }, (_, i) => ({
      id: `r${i}`,
      name: `name${Math.floor(random() * 50)}`,
      team: teams[Math.floor(random() * teams.length)] ?? "red",
      age: random() < 0.1 ? undefined : Math.floor(random() * 60),
      pinned: random() < 0.5,
    }));
    const columns: ColumnDef<Person>[] = [
      { accessorKey: "name" },
      { accessorKey: "team", filterFn: "includesString" },
      { accessorKey: "age", filterFn: "inNumberRange" },
    ];
    const ours = setup({ data, columns });
    let state: Partial<TableState> = {};
    const reference = createTable<Person>({
      data,
      columns,
      getRowId: (row) => row.id,
      getCoreRowModel: getCoreRowModel(),
      getFilteredRowModel: getFilteredRowModel(),
      getSortedRowModel: getSortedRowModel(),
      state,
      renderFallbackValue: null,
      onStateChange: (updater) => {
        state = functionalUpdate(updater, reference.getState());
        reference.setOptions((previous) => ({ ...previous, state }));
      },
    });
    state = reference.initialState;
    reference.setOptions((previous) => ({ ...previous, state }));

    const scenarios: Array<Pick<TableState, "columnFilters" | "globalFilter" | "sorting">> = [
      { columnFilters: [], globalFilter: "", sorting: [{ id: "age", desc: true }] },
      {
        columnFilters: [{ id: "team", value: "re" }],
        globalFilter: "",
        sorting: [
          { id: "team", desc: false },
          { id: "age", desc: false },
        ],
      },
      {
        columnFilters: [{ id: "age", value: [10, 40] }],
        globalFilter: "name1",
        sorting: [
          { id: "name", desc: true },
          { id: "age", desc: true },
        ],
      },
      { columnFilters: [{ id: "team", value: "g" }], globalFilter: "", sorting: [] },
    ];
    for (const scenario of scenarios) {
      for (const table of [ours.table, reference]) {
        table.setColumnFilters(scenario.columnFilters);
        table.setGlobalFilter(scenario.globalFilter);
        table.setSorting(scenario.sorting);
      }
      expect(ours.ids()).toEqual(reference.getRowModel().rows.map((row) => row.id));
    }
  });
});
