import { setTimeout as delay } from "node:timers/promises";

/**
 * Holds reviews until their pull request goes quiet: every event on a pull request (a push, a review request, a
 * reply on a finding) restarts its quiet period, and a review starts only once the period has passed with no event.
 * Of the reviews that waited together, only the newest request goes ahead, and a request someone asked for wins over
 * an automatic one, and a full review someone asked for over any other: it reviews the same, settled head.
 */
export interface SettleTicket { readonly key: string; readonly asked: boolean; readonly full: boolean; superseded: boolean }

const rank = (ticket: SettleTicket): number => ticket.full ? 2 : ticket.asked ? 1 : 0;

export class Settler {
  // shortcut: one small entry per pull request seen, kept until the process restarts (every deploy restarts it)
  private readonly lastEvent = new Map<string, number>();
  private readonly waiting = new Map<string, Set<SettleTicket>>();

  constructor(
    private readonly now: () => number = Date.now,
    private readonly sleep: (ms: number, signal?: AbortSignal) => Promise<unknown> = (ms, signal) => delay(ms, undefined, { signal }),
  ) {}

  /** An event on the pull request `key`. */
  note(key: string): void {
    this.lastEvent.set(key, this.now());
  }

  /** Registers a review request as it arrives, so arrival order decides which request goes ahead. */
  enter(key: string, asked: boolean, full = false): SettleTicket {
    // decided as requests arrive, so requests released together never race over who runs
    const waiting = this.waiting.get(key) ?? new Set();
    this.waiting.set(key, waiting);
    const request = { key, asked, full, superseded: false };
    for (const other of waiting) {
      if (rank(request) >= rank(other)) other.superseded = true;
      else request.superseded = true;
    }
    waiting.add(request);
    this.note(key);
    return request;
  }

  /** Drops a request that will not wait, such as one its settings skip. One `abandoned` while ahead (cancelled,
   * skipped, failed before its review) hands its turn to the newest of the best-ranked requests still waiting. */
  leave(request: SettleTicket, abandoned = false): void {
    const waiting = this.waiting.get(request.key);
    if (!waiting?.delete(request)) return;
    if (waiting.size === 0) this.waiting.delete(request.key);
    else if (abandoned && !request.superseded) {
      const rest = [...waiting];
      const best = Math.max(...rest.map(rank));
      rest.findLast((other) => rank(other) === best)!.superseded = false;
    }
  }

  /** Resolves once the pull request is quiet: true when this request should run. */
  async wait(request: SettleTicket, quietMs: number, signal?: AbortSignal): Promise<boolean> {
    try {
      for (;;) {
        const left = (this.lastEvent.get(request.key) ?? 0) + quietMs - this.now();
        if (left <= 0) break;
        await this.sleep(left, signal);
      }
      return !request.superseded;
    } catch (error) {
      this.leave(request, true);
      throw error;
    } finally {
      this.leave(request);
    }
  }
}
