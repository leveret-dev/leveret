import { setTimeout as delay } from "node:timers/promises";

/**
 * Holds reviews until their pull request goes quiet: every event on a pull request (a push, a review request, a
 * reply on a finding) restarts its quiet period, and a review starts only once the period has passed with no event.
 * Of the reviews that waited together, only the newest request goes ahead, and a request someone asked for wins over
 * an automatic one: it reviews the same, settled head.
 */
export class Settler {
  // shortcut: one small entry per pull request seen, kept until the process restarts (every deploy restarts it)
  private readonly lastEvent = new Map<string, number>();
  private readonly waiting = new Map<string, Set<{ asked: boolean; superseded: boolean }>>();

  constructor(
    private readonly now: () => number = Date.now,
    private readonly sleep: (ms: number, signal?: AbortSignal) => Promise<unknown> = (ms, signal) => delay(ms, undefined, { signal }),
  ) {}

  /** An event on the pull request `key`. */
  note(key: string): void {
    this.lastEvent.set(key, this.now());
  }

  /** Registers a review request and resolves once the pull request is quiet: true when this request should run. */
  async wait(key: string, asked: boolean, quietMs: number, signal?: AbortSignal): Promise<boolean> {
    // decided as requests arrive, so requests released together never race over who runs
    const waiting = this.waiting.get(key) ?? new Set();
    this.waiting.set(key, waiting);
    const request = { asked, superseded: false };
    for (const other of waiting) {
      if (other.asked === asked || asked) other.superseded = true;
      else request.superseded = true;
    }
    waiting.add(request);
    this.note(key);
    try {
      for (;;) {
        const left = (this.lastEvent.get(key) ?? 0) + quietMs - this.now();
        if (left <= 0) break;
        await this.sleep(left, signal);
      }
      return !request.superseded;
    } finally {
      waiting.delete(request);
      if (waiting.size === 0) this.waiting.delete(key);
    }
  }
}
