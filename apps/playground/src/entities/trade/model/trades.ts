export interface Trade {
  id: number;
  symbol: string;
  desk: string;
  side: 'buy' | 'sell';
  trader: string;
  quantity: number;
  price: number;
  pnl: number;
  [metric: `m${number}`]: number;
}

export const SYMBOLS = [
  'AAPL',
  'MSFT',
  'NVDA',
  'AMZN',
  'GOOG',
  'META',
  'TSLA',
  'AMD',
  'INTC',
  'ORCL',
];
export const DESKS = ['equities', 'macro', 'credit', 'rates', 'fx'];
export const SIDES = ['buy', 'sell'];
const TRADERS = [
  'ada',
  'bao',
  'cyd',
  'dev',
  'eli',
  'fox',
  'gus',
  'hal',
  'ivy',
  'jun',
  'kai',
  'lee',
];

export const METRIC_COLUMNS = 40;

export type NumericField = 'quantity' | 'price' | 'pnl' | `m${number}`;

export function isNumericField(field: string): field is NumericField {
  return field === 'quantity' || field === 'price' || field === 'pnl' || /^m\d+$/.test(field);
}

/**
 * Every row is a copy of one template, so all rows share a single object shape. Adding the metric
 * fields one by one to fresh objects pushes V8 into dictionary-mode objects: about 3.2 KB per row
 * instead of 0.6 KB, which is what exhausted the browser heap at a million rows.
 */
function rowTemplate(): Trade {
  const template: Trade = {
    id: 0,
    symbol: '',
    desk: '',
    side: 'buy',
    trader: '',
    quantity: 0,
    price: 0,
    pnl: 0,
  };
  for (let metric = 0; metric < METRIC_COLUMNS; metric++) template[`m${metric}`] = 0;
  return template;
}

function pick<T>(list: readonly T[], next: () => number): T {
  const value = list[Math.floor(next() * list.length)];
  if (value === undefined) throw new Error('Cannot pick from an empty list.');
  return value;
}

function makeTrades(count: number): Trade[] {
  // mulberry32: integer math only, so the sequence does not degenerate like a float LCG.
  let seed = 7;
  const next = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let state = seed;
    state = Math.imul(state ^ (state >>> 15), state | 1);
    state ^= state + Math.imul(state ^ (state >>> 7), state | 61);
    return ((state ^ (state >>> 14)) >>> 0) / 4294967296;
  };
  const template = rowTemplate();
  const rows: Trade[] = [];
  for (let id = 0; id < count; id++) {
    const row: Trade = {
      ...template,
      id,
      symbol: pick(SYMBOLS, next),
      desk: pick(DESKS, next),
      side: next() < 0.5 ? 'buy' : 'sell',
      trader: pick(TRADERS, next),
      quantity: 1 + Math.floor(next() * 5000),
      price: Math.round(next() * 100000) / 100,
      pnl: Math.round((next() - 0.5) * 2000000) / 100,
    };
    for (let metric = 0; metric < METRIC_COLUMNS; metric++)
      row[`m${metric}`] = Math.floor(next() * 10000);
    rows.push(row);
  }
  return rows;
}

// One dataset per size, kept outside React: StrictMode calls state initializers twice, and
// generating a million rows twice doubles the peak memory for nothing.
let cached: { count: number; rows: Trade[] } | undefined;

export function getTrades(count: number): Trade[] {
  if (cached?.count !== count) cached = { count, rows: makeTrades(count) };
  return cached.rows;
}
