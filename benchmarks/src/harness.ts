import { performance } from "node:perf_hooks";

export interface Measurement {
  group: string;
  name: string;
  samples: number;
  median: number;
  p95: number;
  min: number;
  note?: string;
}

export interface MeasureOptions {
  /** Runs before every iteration, outside the timed section. */
  setup?: () => void;
  iterations?: number;
  warmup?: number;
  /** Stop early once this much time (ms) was spent in the timed section. */
  budgetMs?: number;
  note?: string;
}

const results: Measurement[] = [];

function sampleAt(times: readonly number[], index: number): number {
  const time = times[index];
  if (time === undefined) throw new RangeError(`No sample at index ${index}.`);
  return time;
}

export function measure(
  group: string,
  name: string,
  fn: () => unknown,
  options: MeasureOptions = {},
): Measurement {
  const iterations = options.iterations ?? 20;
  const warmup = options.warmup ?? 2;
  const budget = options.budgetMs ?? 3000;
  for (let i = 0; i < warmup; i += 1) {
    options.setup?.();
    fn();
  }
  const times: number[] = [];
  let spent = 0;
  for (let i = 0; i < iterations && (spent < budget || times.length < 3); i += 1) {
    options.setup?.();
    const started = performance.now();
    fn();
    const elapsed = performance.now() - started;
    times.push(elapsed);
    spent += elapsed;
  }
  times.sort((a, b) => a - b);
  const result: Measurement = {
    group,
    name,
    samples: times.length,
    median: sampleAt(times, Math.floor(times.length / 2)),
    p95: sampleAt(times, Math.min(times.length - 1, Math.floor(times.length * 0.95))),
    min: sampleAt(times, 0),
    ...(options.note ? { note: options.note } : {}),
  };
  results.push(result);
  console.log(`${group.padEnd(44)} ${name.padEnd(52)} ${format(result.median).padStart(10)}`);
  return result;
}

export function record(group: string, name: string, value: number, note?: string): void {
  const result: Measurement = {
    group,
    name,
    samples: 1,
    median: value,
    p95: value,
    min: value,
    ...(note ? { note } : {}),
  };
  results.push(result);
  console.log(`${group.padEnd(44)} ${name.padEnd(52)} ${String(value).padStart(10)} ${note ?? ""}`);
}

export function allResults(): readonly Measurement[] {
  return results;
}

export function format(ms: number): string {
  if (ms < 0.01) return `${(ms * 1000).toFixed(2)} µs`;
  if (ms < 10) return `${ms.toFixed(3)} ms`;
  return `${ms.toFixed(1)} ms`;
}

export function toMarkdown(environment: Record<string, string>): string {
  const lines: string[] = [];
  lines.push("# Benchmark results", "");
  for (const [key, value] of Object.entries(environment)) lines.push(`- ${key}: ${value}`);
  lines.push("");
  const groups = [...new Set(results.map((result) => result.group))];
  for (const group of groups) {
    lines.push(
      `## ${group}`,
      "",
      "| Case | Median | p95 | Samples | Note |",
      "| --- | ---: | ---: | ---: | --- |",
    );
    for (const result of results.filter((entry) => entry.group === group)) {
      const isTime = result.samples > 1 || !result.note?.startsWith("value:");
      const median = isTime ? format(result.median) : String(result.median);
      const p95 = isTime ? format(result.p95) : "";
      lines.push(
        `| ${result.name} | ${median} | ${p95} | ${result.samples} | ${result.note ?? ""} |`,
      );
    }
    lines.push("");
  }
  return lines.join("\n");
}
