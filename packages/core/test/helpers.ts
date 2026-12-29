import type { GridEngine, RowId } from '../src';

export interface Person {
  id: number;
  name: string;
  age: number;
  team: string;
  score: number | null;
}

const PERSON_KEYS: ReadonlySet<string> = new Set(['id', 'name', 'age', 'team', 'score']);

function isPersonKey(key: string): key is keyof Person {
  return PERSON_KEYS.has(key);
}

/** Value of a column of `Person`, whose column ids are its keys. */
export function personField(person: Person, columnId: string): Person[keyof Person] {
  if (!isPersonKey(columnId)) throw new Error(`Unknown column ${columnId}.`);
  return person[columnId];
}

/** Returns `value`, failing the test when it is `undefined`. */
export function defined<T>(value: T | undefined, label = 'value'): T {
  if (value === undefined) throw new Error(`Expected ${label} to be defined.`);
  return value;
}

const TEAMS = ['red', 'green', 'blue', 'gold'];
const NAMES = ['ada', 'bob', 'cy', 'dee', 'eve', 'fay', 'gus', 'hal', 'ivy', 'jon'];

/** Random numbers from 0 up to 1 (mulberry32); the same seed gives the same sequence. */
export function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export function makePeople(count: number, seed = 1): Person[] {
  const random = createRandom(seed);
  return Array.from({ length: count }, (_, i) => makePerson(i, random));
}

export function makePerson(id: number, random: () => number): Person {
  return {
    id,
    name: `${NAMES[Math.floor(random() * NAMES.length)]}${Math.floor(random() * 100)}`,
    age: 18 + Math.floor(random() * 50),
    team: defined(TEAMS[Math.floor(random() * TEAMS.length)], 'team'),
    score: random() < 0.1 ? null : Math.round(random() * 1000) / 10,
  };
}

export function visibleIds<TData>(engine: GridEngine<TData>): RowId[] {
  const out: RowId[] = [];
  for (let i = 0; i < engine.access.rows.getCount(); i++)
    out.push(defined(engine.access.rows.getIdAt(i), `id at ${i}`));
  return out;
}

export function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export async function waitFor(check: () => boolean, timeout = 2000): Promise<void> {
  const started = Date.now();
  while (!check()) {
    if (Date.now() - started > timeout) throw new Error('The condition was not met in time.');
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}
