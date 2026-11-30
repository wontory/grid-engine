import { describe, expect, it } from "vitest";

import { Scheduler, createGridEngine, isGridEngineError } from "../src";
import { createInlineWorker } from "../src/worker";
import type { Person } from "./helpers";
import { makePeople, visibleIds } from "./helpers";

describe("scheduler", () => {
  it("runs by priority and cancels superseded keyed tasks", async () => {
    const scheduler = new Scheduler();
    const order: string[] = [];
    const a = scheduler.schedule(() => order.push("background"), { priority: "background" });
    const b = scheduler.schedule(() => order.push("blocking"), { priority: "user-blocking" });
    const first = scheduler.schedule(() => "old", { key: "q" });
    const second = scheduler.schedule(() => "new", { key: "q" });
    await expect(first.promise).rejects.toSatisfy((error) => isGridEngineError(error, "STALE"));
    await expect(second.promise).resolves.toBe("new");
    await Promise.all([a.promise, b.promise]);
    expect(order).toEqual(["blocking", "background"]);
  });

  it("applies backpressure when the queue is full", async () => {
    const scheduler = new Scheduler({ maxQueue: 2 });
    const tasks = [0, 1, 2].map((i) =>
      scheduler.schedule(() => i, { priority: i === 0 ? "background" : "normal" }),
    );
    await expect(tasks[0]?.promise).rejects.toSatisfy((error) =>
      isGridEngineError(error, "BACKPRESSURE"),
    );
    await expect(tasks[2]?.promise).resolves.toBe(2);
  });

  it("time-slices generators and stops on cancel", async () => {
    const scheduler = new Scheduler({ sliceMs: 0 });
    let steps = 0;
    function* work(): Generator<void, number> {
      for (let i = 0; i < 1000; i += 1) {
        steps += 1;
        yield;
      }
      return steps;
    }
    const task = scheduler.schedule((ctx) => Scheduler.drive(work(), ctx));
    setTimeout(() => task.cancel(), 1);
    await expect(task.promise).rejects.toSatisfy((error) => isGridEngineError(error, "CANCELLED"));
    expect(steps).toBeLessThan(1000);
  });
});

describe("worker and async execution", () => {
  it("runs filter and sort in the worker and matches the main thread", async () => {
    const data = makePeople(3000, 21);
    const columns = [
      { id: "team" },
      { id: "age" },
      { id: "score" },
      { id: "name", sortingFn: "basic" as const },
    ];
    const main = createGridEngine<Person>({ data, columns, execution: { mode: "sync" } });
    const worker = createGridEngine<Person>({
      data,
      columns,
      execution: { worker: createInlineWorker, workerThreshold: 1000 },
    });
    const queries = [
      {
        filters: [{ columnId: "team", operator: "equals" as const, value: "red" }],
        sorting: [{ columnId: "age", desc: true }],
      },
      { globalFilter: "ada", sorting: [{ columnId: "score" }, { columnId: "name" }] },
      { filters: [{ columnId: "age", value: [30, 40] }] },
    ];
    for (const query of queries) {
      main.query.set(query);
      const result = await worker.query.execute(query);
      expect(result.location).toBe("worker");
      expect(visibleIds(worker)).toEqual(visibleIds(main));
    }
    expect(worker.getMetrics().worker.requests).toBe(3);
  });

  it("applies changes committed while the worker was running", async () => {
    const data = makePeople(2000, 4);
    const engine = createGridEngine<Person>({
      data,
      execution: { worker: createInlineWorker, workerThreshold: 100 },
    });
    const reference = createGridEngine<Person>({ data, execution: { mode: "sync" } });
    const query = {
      filters: [{ columnId: "team", operator: "equals" as const, value: "red" }],
      sorting: [{ columnId: "age" }],
    };
    const pending = engine.query.execute(query);
    engine.data.update(1, { team: "red", age: 1 });
    engine.data.delete(2);
    engine.data.insert({ id: 9999, name: "new", age: 0, team: "red", score: 1 });
    await pending;
    reference.data.update(1, { team: "red", age: 1 });
    reference.data.delete(2);
    reference.data.insert({ id: 9999, name: "new", age: 0, team: "red", score: 1 });
    reference.query.set(query);
    expect(visibleIds(engine)).toEqual(visibleIds(reference));

    // Later mutations keep the worker replica in sync.
    engine.data.update(3, { team: "red" });
    reference.data.update(3, { team: "red" });
    engine.query.set({ sorting: [{ columnId: "name" }] });
    await engine.query.execute(query);
    reference.query.set(query);
    expect(visibleIds(engine)).toEqual(visibleIds(reference));
  });

  it("time-slices large main-thread runs", async () => {
    const data = makePeople(20_000, 8);
    const engine = createGridEngine<Person>({ data, execution: { asyncThreshold: 10_000 } });
    const reference = createGridEngine<Person>({ data, execution: { mode: "sync" } });
    const query = {
      filters: [{ columnId: "name", value: "e" }],
      sorting: [{ columnId: "score", desc: true }],
    };
    const result = engine.query.execute(query);
    expect(engine.query.getState().status).toBe("running");
    await result;
    reference.query.set(query);
    expect(visibleIds(engine)).toEqual(visibleIds(reference));
    expect(engine.query.getState().status).toBe("idle");
  });

  it("cancels a superseded async query", async () => {
    const engine = createGridEngine<Person>({
      data: makePeople(20_000),
      execution: { asyncThreshold: 10_000 },
    });
    const first = engine.query.execute({ sorting: [{ columnId: "age" }] });
    const second = engine.query.execute({ sorting: [{ columnId: "score" }] });
    await expect(first).rejects.toBeDefined();
    await second;
    expect(engine.query.get().sorting?.[0]?.columnId).toBe("score");
  });
});
