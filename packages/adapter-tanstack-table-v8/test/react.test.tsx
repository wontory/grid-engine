// @vitest-environment jsdom
import { createGridEngine } from "@grid-engine/core";
import type { ColumnDef, Table } from "@tanstack/react-table";
import { act, cleanup, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { useEngineTable } from "../src/react";

interface Item {
  id: number;
  name: string;
  score: number;
}

const items: Item[] = [
  { id: 1, name: "one", score: 30 },
  { id: 2, name: "two", score: 10 },
  { id: 3, name: "three", score: 20 },
];

const columns: ColumnDef<Item>[] = [
  { accessorKey: "name", header: "Name" },
  { accessorKey: "score", header: "Score" },
];

let current: Table<Item> | undefined;

function Grid({ engine }: { engine: ReturnType<typeof createGridEngine<Item>> }) {
  const table = useEngineTable<Item>(engine, { columns });
  useEffect(() => {
    current = table;
  });
  return (
    <ul>
      {table.getRowModel().rows.map((row) => (
        <li key={row.id} data-testid="row">
          {row.getValue<string>("name")}:{row.getValue<number>("score")}
        </li>
      ))}
    </ul>
  );
}

const rows = () => screen.getAllByTestId("row").map((node) => node.textContent);

afterEach(() => {
  cleanup();
  current = undefined;
});

describe("useEngineTable (v8)", () => {
  it("renders engine rows and follows table sorting state", () => {
    const engine = createGridEngine<Item>({ data: items });
    render(<Grid engine={engine} />);
    expect(rows()).toEqual(["one:30", "two:10", "three:20"]);
    act(() => current?.setSorting([{ id: "score", desc: true }]));
    expect(rows()).toEqual(["one:30", "three:20", "two:10"]);
  });

  it("re-renders on engine mutations", () => {
    const engine = createGridEngine<Item>({ data: items });
    render(<Grid engine={engine} />);
    act(() => engine.data.delete(1));
    expect(rows()).toEqual(["two:10", "three:20"]);
  });
});
