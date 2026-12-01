import { createGridEngine } from "@grid-engine/core";
import type { GridEngine } from "@grid-engine/core";
import type {
  ColumnDef,
  ColumnFiltersState,
  FilterFn,
  SortFn,
  SortingState,
  TableFeatures,
} from "@tanstack/table-core";
import {
  columnFilteringFeature,
  constructTable,
  createFilteredRowModel,
  createSortedRowModel,
  filterFn_inNumberRange,
  filterFn_includesString,
  globalFilteringFeature,
  rowSelectionFeature,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  sortFn_text,
  tableFeatures,
} from "@tanstack/table-core";
import { storeReactivityBindings } from "@tanstack/table-core/store-reactivity-bindings";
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

const sortFns = { alphanumeric: sortFn_alphanumeric, text: sortFn_text, basic: sortFn_basic };
const filterFns = {
  includesString: filterFn_includesString,
  inNumberRange: filterFn_inNumberRange,
};

function createFeatures(
  engine: GridEngine<Person>,
  rowModel?: EngineFilteredRowModelOptions<TableFeatures, Person>,
) {
  return tableFeatures({
    coreReactivityFeature: storeReactivityBindings(),
    columnFilteringFeature,
    globalFilteringFeature,
    rowSortingFeature,
    rowSelectionFeature,
    filteredRowModel: engineFilteredRowModel(engine, rowModel),
    filterFns,
    sortFns,
  });
}

type Features = ReturnType<typeof createFeatures>;

const atLeast: FilterFn<Features, Person> = (row, columnId, value: number) =>
  (row.getValue<number | undefined>(columnId) ?? -1) >= value;
atLeast.resolveFilterValue = (value) => Number(value);

const startsWith: FilterFn<Features, Person> = (row, columnId, value: { prefix: string }) =>
  String(row.getValue(columnId)).toLowerCase().startsWith(value.prefix);

const byLength: SortFn<Features, Person> = (rowA, rowB, columnId) =>
  String(rowA.getValue(columnId)).length - String(rowB.getValue(columnId)).length;

type Columns = ColumnDef<Features, Person>[];

const baseColumns: Columns = [
  { accessorKey: "name" },
  { accessorKey: "team" },
  { accessorKey: "age", filterFn: atLeast },
];

function setup(
  input: {
    data?: Person[];
    columns?: Columns;
    globalFilterFn?: FilterFn<Features, Person>;
    rowModel?: EngineFilteredRowModelOptions<TableFeatures, Person>;
  } = {},
) {
  const engine = createGridEngine<Person>({
    getRowId: (row) => row.id,
    execution: { mode: "sync" },
  });
  const features = createFeatures(engine, input.rowModel);
  const table = constructTable<Features, Person>({
    features,
    data: input.data ?? people,
    columns: input.columns ?? baseColumns,
    getRowId: (row) => row.id,
    ...(input.globalFilterFn ? { globalFilterFn: input.globalFilterFn } : {}),
  });
  const setData = (data: Person[]) => table.setOptions((previous) => ({ ...previous, data }));
  const ids = () => table.getRowModel().rows.map((row) => row.id);
  return { engine, table, ids, setData };
}

describe("engineFilteredRowModel (v9)", () => {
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
    const { table, ids } = setup({ globalFilterFn: startsWith });
    table.setGlobalFilter({ prefix: "b" });
    // "Bob" by name, "Dee" by team "blue".
    expect(ids()).toEqual(["b", "d"]);
    table.setGlobalFilter({ prefix: "r" });
    expect(ids()).toEqual(["a", "c", "e"]);
  });

  it("uses createRowFilter and refilters when filterDeps change", () => {
    const mode = { current: "or" };
    let filters: ColumnFiltersState = [];
    const { table, ids } = setup({
      rowModel: {
        createRowFilter: () => {
          if (filters.length === 0) return null;
          const active = filters;
          return mode.current === "or"
            ? (row) => active.some((f) => row.getValue(f.id) === f.value)
            : (row) => active.every((f) => row.getValue(f.id) === f.value);
        },
        filterDeps: () => [mode.current],
      },
    });
    filters = [
      { id: "team", value: "blue" },
      { id: "name", value: "Ann" },
    ];
    table.setColumnFilters(filters);
    expect(ids()).toEqual(["a", "b", "d"]);
    mode.current = "and";
    expect(ids()).toEqual([]);
  });

  it("sorts with a function sortFn, desc and invertSorting", () => {
    const data: Person[] = [
      { id: "1", name: "ccc", team: "x", age: 1, pinned: false },
      { id: "2", name: "a", team: "x", age: 2, pinned: false },
      { id: "3", name: "bb", team: "x", age: 3, pinned: false },
    ];
    const { table, ids } = setup({ data, columns: [{ accessorKey: "name", sortFn: byLength }] });
    table.setSorting([{ id: "name", desc: false }]);
    expect(ids()).toEqual(["2", "3", "1"]);
    table.setSorting([{ id: "name", desc: true }]);
    expect(ids()).toEqual(["1", "3", "2"]);

    const inverted = setup({
      data,
      columns: [{ accessorKey: "name", sortFn: byLength, invertSorting: true }],
    });
    inverted.table.setSorting([{ id: "name", desc: false }]);
    expect(inverted.ids()).toEqual(["1", "3", "2"]);
  });

  it("keeps undefined last in both directions with sortUndefined 'last'", () => {
    const { table, ids } = setup({
      columns: [{ accessorKey: "age", sortUndefined: "last", sortFn: "basic" }],
    });
    table.setSorting([{ id: "age", desc: false }]);
    expect(ids().at(-1)).toBe("c");
    table.setSorting([{ id: "age", desc: true }]);
    expect(ids()).toEqual(["d", "a", "b", "e", "c"]);
  });

  it("flips a numeric sortUndefined with the direction", () => {
    const { table, ids } = setup({
      columns: [{ accessorKey: "age", sortUndefined: -1, sortFn: "basic" }],
    });
    table.setSorting([{ id: "age", desc: false }]);
    expect(ids()[0]).toBe("c");
    table.setSorting([{ id: "age", desc: true }]);
    expect(ids().at(-1)).toBe("c");
  });

  it("breaks ties with the next sorting entry, then with the data order", () => {
    const { table, ids } = setup({
      columns: [
        { accessorKey: "team", sortFn: "text" },
        { accessorKey: "age", sortFn: "basic" },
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

  it("resolves 'auto' sort functions without reading its own row model", () => {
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
      columns: [{ accessorKey: "age", sortFn: "basic" }],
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
    const counted: FilterFn<Features, Person> = (row, columnId, value: number) => {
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
    const columns = [
      { accessorKey: "name" },
      { accessorKey: "team", filterFn: "includesString" },
      { accessorKey: "age", filterFn: "inNumberRange" },
    ] as const;
    const ours = setup({ data, columns: [...columns] });
    const referenceFeatures = tableFeatures({
      coreReactivityFeature: storeReactivityBindings(),
      columnFilteringFeature,
      globalFilteringFeature,
      rowSortingFeature,
      filteredRowModel: createFilteredRowModel(),
      sortedRowModel: createSortedRowModel(),
      filterFns,
      sortFns,
    });
    const reference = constructTable<typeof referenceFeatures, Person>({
      features: referenceFeatures,
      data,
      columns: [...columns],
      getRowId: (row) => row.id,
    });

    const scenarios: Array<{
      columnFilters: ColumnFiltersState;
      globalFilter: string;
      sorting: SortingState;
    }> = [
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
