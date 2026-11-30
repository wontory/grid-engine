// @vitest-environment jsdom
import { createGridEngine } from "@grid-engine/core";
import type { ColumnDef, ReactTable } from "@tanstack/react-table";
import { rowExpandingFeature, rowSortingFeature, tableFeatures } from "@tanstack/react-table";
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

const features = tableFeatures({ rowSortingFeature, rowExpandingFeature });
type Features = typeof features;
const columns: ColumnDef<Features, Item>[] = [
  { accessorKey: "name", header: "Name" },
  { accessorKey: "score", header: "Score" },
];

let current: ReactTable<Features, Item> | undefined;

function Grid({ engine }: { engine: ReturnType<typeof createGridEngine<Item>> }) {
  const table = useEngineTable<Features, Item>(engine, { features, columns });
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

describe("useEngineTable (v9)", () => {
  it("renders engine rows and follows table sorting state", () => {
    const engine = createGridEngine<Item>({ data: items });
    render(<Grid engine={engine} />);
    expect(rows()).toEqual(["one:30", "two:10", "three:20"]);
    act(() => current?.setSorting([{ id: "score", desc: false }]));
    expect(rows()).toEqual(["two:10", "three:20", "one:30"]);
    expect(engine.query.get().sorting).toEqual([{ columnId: "score", desc: false }]);
  });

  it("re-renders on engine mutations", () => {
    const engine = createGridEngine<Item>({ data: items });
    render(<Grid engine={engine} />);
    act(() => engine.data.update(2, { name: "TWO" }));
    expect(rows()).toContain("TWO:10");
    act(() => engine.data.insert({ id: 4, name: "four", score: 0 }));
    expect(rows()).toHaveLength(4);
  });

  it("does not destroy the engine on unmount", () => {
    const engine = createGridEngine<Item>({ data: items });
    const { unmount } = render(<Grid engine={engine} />);
    unmount();
    expect(engine.isDestroyed).toBe(false);
  });
});
