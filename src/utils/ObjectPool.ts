export class ObjectPool<T> {
  private pool: T[] = [];
  private activeCount = 0;

  constructor(
    private readonly factory: () => T,
    private readonly resetFn?: (item: T) => void,
    initialSize = 0
  ) {
    for (let i = 0; i < initialSize; i++) {
      this.pool.push(this.factory());
    }
  }

  acquire(): T {
    this.activeCount++;
    const item = this.pool.pop();
    if (item !== undefined) {
      return item;
    }
    return this.factory();
  }

  release(item: T): void {
    this.resetFn?.(item);
    this.pool.push(item);
    if (this.activeCount > 0) {
      this.activeCount--;
    }
  }

  getAvailableCount(): number {
    return this.pool.length;
  }

  getActiveCount(): number {
    return this.activeCount;
  }

  clear(): void {
    this.pool.length = 0;
    this.activeCount = 0;
  }
}
