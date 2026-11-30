export interface LruOptions<V> {
  maxEntries: number;
  /** Relative cost of an entry; entries are evicted while the total exceeds `maxCost`. */
  cost?: (value: V) => number;
  maxCost?: number;
  onEvict?: (key: string, value: V) => void;
}

/** Small LRU map built on insertion-ordered `Map`. */
export class LruCache<V> {
  private readonly entries = new Map<string, V>();
  private totalCost = 0;
  private readonly options: LruOptions<V>;
  hits = 0;
  misses = 0;
  evictions = 0;

  constructor(options: LruOptions<V>) {
    this.options = options;
  }

  get size(): number {
    return this.entries.size;
  }

  get cost(): number {
    return this.totalCost;
  }

  get(key: string): V | undefined {
    const value = this.entries.get(key);
    if (value === undefined) {
      this.misses += 1;
      return undefined;
    }
    this.hits += 1;
    this.entries.delete(key);
    this.entries.set(key, value);
    return value;
  }

  peek(key: string): V | undefined {
    return this.entries.get(key);
  }

  set(key: string, value: V): void {
    const previous = this.entries.get(key);
    if (previous !== undefined) {
      this.totalCost -= this.costOf(previous);
      this.entries.delete(key);
    }
    this.entries.set(key, value);
    this.totalCost += this.costOf(value);
    this.evict();
  }

  delete(key: string): boolean {
    const value = this.entries.get(key);
    if (value === undefined) return false;
    this.totalCost -= this.costOf(value);
    this.entries.delete(key);
    return true;
  }

  clear(): void {
    this.entries.clear();
    this.totalCost = 0;
  }

  keys(): IterableIterator<string> {
    return this.entries.keys();
  }

  private costOf(value: V): number {
    return this.options.cost ? this.options.cost(value) : 1;
  }

  private evict(): void {
    const { maxEntries, maxCost } = this.options;
    const overBudget = () =>
      this.entries.size > maxEntries ||
      (maxCost !== undefined && this.totalCost > maxCost && this.entries.size > 1);
    while (overBudget()) {
      const oldest = this.entries.entries().next();
      if (oldest.done) return;
      const [key, value] = oldest.value;
      this.entries.delete(key);
      this.totalCost -= this.costOf(value);
      this.evictions += 1;
      this.options.onEvict?.(key, value);
    }
  }
}
