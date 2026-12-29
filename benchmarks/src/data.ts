export interface BenchRow {
  id: number;
  name: string;
  team: string;
  status: string;
  age: number;
  score: number;
  amount: number;
  created: number;
  [key: string]: number | string;
}

const teams = ['red', 'green', 'blue', 'gold', 'black', 'white', 'pink', 'gray'];
const statuses = ['active', 'pending', 'closed', 'archived'];
const words = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel', 'india'];

function pick<T>(items: readonly T[], next: () => number): T {
  const item = items[Math.floor(next() * items.length)];
  if (item === undefined) throw new RangeError('Random index out of range.');
  return item;
}

/** Seeded generator, so every run measures the same rows. */
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Deterministic rows; `extraColumns` adds numeric columns `c0…cN` for wide-grid scenarios. */
export function makeRows(count: number, extraColumns = 0, seed = 1): BenchRow[] {
  const next = random(seed);
  const rows: BenchRow[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const row: BenchRow = {
      id: i,
      name: `${pick(words, next)}-${Math.floor(next() * 100_000)}`,
      team: pick(teams, next),
      status: pick(statuses, next),
      age: 18 + Math.floor(next() * 60),
      score: Math.round(next() * 10_000) / 100,
      amount: Math.floor(next() * 1_000_000),
      created: 1_600_000_000_000 + Math.floor(next() * 100_000_000_000),
    };
    for (let column = 0; column < extraColumns; column++)
      row[`c${column}`] = Math.floor(next() * 1000);
    rows[i] = row;
  }
  return rows;
}

export const baseColumns = [
  { id: 'name', accessorKey: 'name' },
  { id: 'team', accessorKey: 'team' },
  { id: 'status', accessorKey: 'status' },
  { id: 'age', accessorKey: 'age' },
  { id: 'score', accessorKey: 'score' },
  { id: 'amount', accessorKey: 'amount' },
  { id: 'created', accessorKey: 'created' },
];
