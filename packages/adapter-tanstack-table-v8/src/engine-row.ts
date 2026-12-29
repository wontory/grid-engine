/**
 * The row custom filter and sort functions receive in engine mode, in the browser and in the
 * worker. It is a structural subset of TanStack's `Row`: functions typed for this row can be used
 * as `filterFn` / `sortingFn` / `globalFilterFn` directly. Feature methods (`getIsSelected`, `table`,
 * `getAllCells`, ...) do not exist on it.
 */
export interface EngineRow<TData> {
  /** The row id (the table's `getRowId`). */
  readonly id: string;
  /** Base position of the row in the engine data (in the worker: its storage slot). */
  readonly index: number;
  readonly original: TData;
  /** Always `0`: rows are filtered and sorted before grouping. */
  readonly depth: number;
  readonly parentId?: string | undefined;
  /** Value through the column's accessor, computed once per row and column. */
  getValue(columnId: string): unknown;
  /** The column's `getUniqueValues`, else `[getValue(columnId)]`. */
  getUniqueValues(columnId: string): readonly unknown[];
}

/** Sort function typed for engine rows; assignable to TanStack's `sortingFn`. */
export type EngineSortFn<TData> = (
  rowA: EngineRow<TData>,
  rowB: EngineRow<TData>,
  columnId: string,
) => number;

/** How engine rows read values: column accessors, ids, positions and the context. */
export interface EngineRowSource<TData> {
  read(columnId: string, original: TData): unknown;
  uniqueValues(columnId: string, original: TData): readonly unknown[] | undefined;
  context: unknown;
}

class Row<TData> implements EngineRow<TData> {
  private values: Map<string, unknown> | undefined;

  constructor(
    readonly id: string,
    readonly index: number,
    readonly original: TData,
    readonly source: EngineRowSource<TData>,
  ) {}

  get depth(): number {
    return 0;
  }

  get parentId(): string | undefined {
    return undefined;
  }

  getValue(columnId: string): unknown {
    this.values ??= new Map();
    if (this.values.has(columnId)) return this.values.get(columnId);
    const value = this.source.read(columnId, this.original);
    this.values.set(columnId, value);
    return value;
  }

  getUniqueValues(columnId: string): readonly unknown[] {
    return this.source.uniqueValues(columnId, this.original) ?? [this.getValue(columnId)];
  }
}

export function createEngineRow<TData>(
  id: string,
  index: number,
  original: TData,
  source: EngineRowSource<TData>,
): EngineRow<TData> {
  return new Row(id, index, original, source);
}

/**
 * The engine context (the `context` option of the table wiring) as seen by a function: external
 * state registered functions may read, in the browser and in the worker. `undefined` for rows that
 * are not engine rows.
 */
export function getEngineContext(row: unknown): unknown {
  return row instanceof Row ? row.source.context : undefined;
}

/** The column definition fields engine rows read. */
export interface RowSourceDef<TData> {
  accessorKey?: unknown;
  accessorFn?(originalRow: TData, index: number): unknown;
  getUniqueValues?(originalRow: TData, index: number): readonly unknown[];
}

/** An engine row source reading values through column definitions (by column id). */
export function createEngineRowSource<TData>(
  defs: ReadonlyMap<string, RowSourceDef<TData>>,
): EngineRowSource<TData> {
  const readers = new Map<string, (row: TData) => unknown>();
  const uniques = new Map<string, (row: TData) => readonly unknown[]>();
  for (const [id, def] of defs) {
    const { accessorFn, getUniqueValues } = def;
    if (accessorFn) readers.set(id, (row) => accessorFn(row, -1));
    else if (def.accessorKey !== undefined) readers.set(id, readPath(String(def.accessorKey)));
    if (getUniqueValues) uniques.set(id, (row) => getUniqueValues(row, -1));
  }
  return {
    read: (columnId, row) => readers.get(columnId)?.(row),
    uniqueValues: (columnId, row) => uniques.get(columnId)?.(row),
    context: undefined,
  };
}

export function readPath(key: string): (row: unknown) => unknown {
  const parts = key.split('.');
  return (row) => {
    let current: unknown = row;
    for (const part of parts) {
      if (current === null || current === undefined) return undefined;
      current = Reflect.get(Object(current), part);
    }
    return current;
  };
}
