/** Each reader owns its own slots. Waiting is FIFO and unbounded unless the reader sets a limit. */
export class ReadQueue {
  private active = 0;
  private readonly waiting: Array<() => void> = [];

  constructor(
    private readonly concurrency: number,
    private readonly limit?: { maxWaiting: number; busy: () => Error },
  ) {}

  async run<T>(read: () => Promise<T>): Promise<T> {
    if (this.active < this.concurrency) this.active++;
    else {
      if (this.limit && this.waiting.length >= this.limit.maxWaiting) throw this.limit.busy();
      await new Promise<void>(resolve => this.waiting.push(resolve));
    }
    try {
      return await read();
    } finally {
      // Reserve the released slot for the oldest waiter before admitting any new arrivals.
      const next = this.waiting.shift();
      if (next) next();
      else this.active--;
    }
  }
}
