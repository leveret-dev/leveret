import { setTimeout as delay } from "node:timers/promises";

/**
 * Holds reviews until their pull request goes quiet: every event on a pull request (a push, a review request, a
 * reply on a finding) restarts its quiet period, and a review starts only once the period has passed with no event.
 * Of the reviews that waited together, only the newest request of each kind (automatic, or asked for) goes ahead:
 * it reviews the same, settled head.
 */
export class Settler {
  private readonly lastEvent = new Map<string, number>();
  private readonly newest = new Map<string, object>();

  constructor(
    private readonly now: () => number = Date.now,
    private readonly sleep: (ms: number, signal?: AbortSignal) => Promise<unknown> = (ms, signal) => delay(ms, undefined, { signal }),
  ) {}

  /** An event on the pull request `key`. */
  note(key: string): void {
    this.lastEvent.set(key, this.now());
  }

  /** Registers a review request and resolves once the pull request is quiet: true when this request should run. */
  async wait(key: string, kind: string, quietMs: number, signal?: AbortSignal): Promise<boolean> {
    const request = {};
    const slot = `${key}\n${kind}`;
    this.newest.set(slot, request);
    this.note(key);
    try {
      for (;;) {
        const left = (this.lastEvent.get(key) ?? 0) + quietMs - this.now();
        if (left <= 0) break;
        await this.sleep(left, signal);
      }
      return this.newest.get(slot) === request;
    } finally {
      if (this.newest.get(slot) === request) this.newest.delete(slot);
    }
  }
}
