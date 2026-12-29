import type { ModelTokens, SessionUsage } from "../runner/operator-progress.js";

// What a review's sessions would cost at each model's API price: the operator dashboard's estimate. The table ships
// below and the server configuration's `prices` overrides it per model. Prices are never fetched: a review sends its
// usage nowhere.

/** USD per million tokens. `input` is uncached input; a cache read or write is priced on its own. */
export interface Prices { input: number; cacheRead: number; cacheWrite: number; output: number }
/** A scheduled price change taking effect on `from` (UTC `YYYY-MM-DD`). */
export interface ScheduledPrice extends Prices { from: string; longContext?: Prices & { above: number } }
/**
 * A model's prices, and its long-context prices when it has them: a call whose prompt (input, cache read and cache
 * write) is above `above` tokens pays those for all its tokens. Optional `changes` hold scheduled price changes in
 * ascending UTC `from` (`YYYY-MM-DD`) order.
 */
export interface ModelPrice extends Prices {
  longContext?: Prices & { above: number };
  changes?: readonly ScheduledPrice[];
}
export type PriceTable = Record<string, ModelPrice>;

/** When the shipped prices were read from each provider's official pricing page. */
export const PRICES_AS_OF = "2026-12-11";

const price = (
  input: number,
  cacheRead: number,
  cacheWrite: number,
  output: number,
  longContext?: ModelPrice["longContext"],
  changes?: readonly ScheduledPrice[],
): ModelPrice => ({
  input,
  cacheRead,
  cacheWrite,
  output,
  ...(longContext ? { longContext } : {}),
  ...(changes?.length ? { changes } : {}),
});
const since = (
  from: string,
  input: number,
  cacheRead: number,
  cacheWrite: number,
  output: number,
  longContext?: ModelPrice["longContext"],
): ScheduledPrice => ({ from, input, cacheRead, cacheWrite, output, ...(longContext ? { longContext } : {}) });
const long = (above: number, input: number, cacheRead: number, cacheWrite: number, output: number) => ({ above, input, cacheRead, cacheWrite, output });

export const DEFAULT_PRICES: PriceTable = {
  // https://platform.claude.com/docs/en/about-claude/pricing. Claude Code writes the 1-hour cache on a subscription
  // within its plan and the 5-minute cache with an API key; a cache write is priced at the 1-hour write price.
  "claude-fable-5-2": price(8, 0.2, 16, 40),
  "claude-fable-5-1": price(10, 0.25, 20, 50),
  "claude-fable-5": price(10, 1, 20, 50),
  "claude-opus-5-5": price(4, 0.2, 8, 20),
  "claude-opus-5": price(5, 0.5, 10, 25),
  "claude-opus-4-8": price(5, 0.5, 10, 25),
  "claude-opus-4-7": price(5, 0.5, 10, 25),
  "claude-opus-4-6": price(5, 0.5, 10, 25),
  "claude-sonnet-5-5": price(2, 0.1, 4, 10),
  "claude-sonnet-5": price(2, 0.2, 4, 10),
  "claude-sonnet-4-6": price(3, 0.3, 6, 15),
  "claude-haiku-5-5": price(0.1, 0.01, 0.2, 0.5, long(100_000, 0.5, 0.05, 1, 2.5)),
  "claude-haiku-4-5": price(1, 0.1, 2, 5),
  // https://developers.openai.com/api/docs/pricing, standard tier; long context is above 272K input tokens. A cache
  // write is priced at the 30-minute write price, and where the page lists none, at the input price.
  "gpt-6.2-astra": price(8, 0.4, 10, 40, long(272_000, 16, 0.8, 20, 60)),
  "gpt-6.2-sol": price(2, 0.1, 2.5, 10, long(272_000, 4, 0.2, 5, 15)),
  "gpt-6.1-sol": price(2, 0.1, 2.5, 10, long(272_000, 4, 0.2, 5, 15)),
  "gpt-6.1-terra": price(1, 0.05, 1.25, 5, long(272_000, 2, 0.1, 2.5, 7.5)),
  "gpt-6-astra": price(10, 1, 12.5, 50, long(272_000, 20, 2, 25, 75)),
  "gpt-6-sol": price(2, 0.2, 2.5, 10, long(272_000, 4, 0.4, 5, 15)),
  "gpt-6-luna": price(0.1, 0.01, 0.125, 0.5, long(272_000, 0.2, 0.02, 0.25, 0.75)),
  "gpt-5.6-sol": price(5, 0.5, 6.25, 30, long(272_000, 10, 1, 12.5, 45)),
  "gpt-5.6-terra": price(2, 0.2, 2.5, 12, long(272_000, 4, 0.4, 5, 18)),
  "gpt-5.6-luna": price(0.2, 0.02, 0.25, 1.2, long(272_000, 0.4, 0.04, 0.5, 1.8)),
  "gpt-5.5": price(5, 0.5, 5, 30, long(272_000, 10, 1, 10, 45)),
  "gpt-5.4": price(2.5, 0.25, 2.5, 15, long(272_000, 5, 0.5, 5, 22.5)),
  "gpt-5.3-codex": price(1.75, 0.175, 1.75, 14),
  // https://docs.grok.com/docs/models (docs.x.ai redirects there): a prompt that reaches 200K tokens pays the higher
  // prices. The page lists no cache-write price, so a write is priced as input.
  "grok-4.7": price(2, 0.5, 2, 6, long(199_999, 4, 1, 4, 12)),
  "grok-4.6": price(2, 0.5, 2, 6, long(199_999, 4, 1, 4, 12)),
  "grok-4.5": price(2, 0.3, 2, 6, long(199_999, 4, 0.6, 4, 12)),
  "grok-4.3": price(1.25, 0.2, 1.25, 2.5, long(199_999, 2.5, 0.4, 2.5, 5)),
  // https://ai.google.dev/gemini-api/docs/pricing (now https://aistudio.google.com/docs/pricing), standard tier. Gemini
  // has no separate cache-write price until 2027-01-12 (1.25x base input on Gemini 4 models;
  // https://aistudio.google.com/docs/caching), so writes are priced as input before then; output includes thinking.
  // Gemini 3.8 Flash and 3.6 Flash standard prices double on 2027-01-01.
  "gemini-4-neon": price(3, 0.15, 3, 15, undefined, [since("2027-01-12", 3, 0.15, 3.75, 15)]),
  "gemini-4-carbon": price(4, 0.2, 4, 20, undefined, [since("2027-01-12", 4, 0.2, 5, 20)]),
  "gemini-4-hydrogen": price(1.5, 0.075, 1.5, 7.5, undefined, [since("2027-01-12", 1.5, 0.075, 1.875, 7.5)]),
  "gemini-3.1-pro-preview": price(2, 0.2, 2, 12, long(200_000, 4, 0.4, 4, 18)),
  "gemini-3.8-flash": price(0.75, 0.075, 0.75, 3.75, undefined, [since("2027-01-01", 1.5, 0.15, 1.5, 7.5)]),
  "gemini-3.6-flash": price(0.75, 0.075, 0.75, 3.75, undefined, [since("2027-01-01", 1.5, 0.15, 1.5, 7.5)]),
};

/** An estimate in USD: exact when `min` and `max` agree, else the range its unknown context tier leaves. */
export interface Cost { min: number; max: number }
export type Tier = "standard" | "long" | "not reported";

const at = (prices: Prices, t: ModelTokens): number =>
  (t.input * prices.input + t.cacheRead * prices.cacheRead + t.cacheWrite * prices.cacheWrite + t.output * prices.output) / 1e6;

const utcDay = (when?: string): string => {
  const parsed = when ? Date.parse(when) : NaN;
  return new Date(Number.isFinite(parsed) ? parsed : Date.now()).toISOString().slice(0, 10);
};

/**
 * A model's price at `when` (ISO timestamp or `YYYY-MM-DD`; defaults to now): under its own name, else without a date
 * or bracketed suffix (`claude-haiku-4-5-20251001`, `gpt-5.5-2026-04-23`, `x[1m]`). Scheduled `changes` apply when
 * their UTC `from` date is on or before `when`.
 */
export function modelPrice(model: string, table: PriceTable, when?: string): ModelPrice | undefined {
  for (const name of [model, model.replace(/\[[^\]]*\]$/, "").replace(/-(?:\d{8}|\d{4}-\d{2}-\d{2})$/, "")]) {
    if (Object.hasOwn(table, name)) {
      const entry = table[name];
      if (!entry.changes?.length) return entry;
      const day = utcDay(when);
      let active: ModelPrice = entry;
      for (const change of entry.changes) {
        if (change.from <= day) active = change;
      }
      return active;
    }
  }
  return undefined;
}

/**
 * One model's tokens at its price. For a model with `longContext` prices, a peak context within the threshold (or, with
 * none reported, a context window within it, or all its prompt tokens together within it) uses the standard prices. Otherwise the cost is the range between the two
 * tiers: a peak context above the threshold shows only that some calls paid the long-context prices.
 */
export function modelCost(tokens: ModelTokens, table: PriceTable, when?: string): { cost: Cost; tier: Tier } | undefined {
  const prices = modelPrice(tokens.model, table, when);
  if (!prices) return undefined;
  const standard = at(prices, tokens);
  const { longContext } = prices;
  if (!longContext) return { cost: { min: standard, max: standard }, tier: "standard" };
  // no call's prompt is larger than all the session's prompt tokens together
  const whole = tokens.input + tokens.cacheRead + tokens.cacheWrite;
  const reach = tokens.peakContext ?? (tokens.contextWindow !== undefined && tokens.contextWindow <= longContext.above ? tokens.contextWindow : undefined)
    ?? (whole <= longContext.above ? whole : undefined);
  if (reach !== undefined && reach <= longContext.above) return { cost: { min: standard, max: standard }, tier: "standard" };
  // each call paid one tier or the other: per token kind, the cheaper rate bounds it from below, the dearer from above
  const bound = (pick: (a: number, b: number) => number): number => at({
    input: pick(prices.input, longContext.input), cacheRead: pick(prices.cacheRead, longContext.cacheRead),
    cacheWrite: pick(prices.cacheWrite, longContext.cacheWrite), output: pick(prices.output, longContext.output),
  }, tokens);
  return { cost: { min: bound(Math.min), max: bound(Math.max) }, tier: reach === undefined ? "not reported" : "long" };
}

/**
 * Tokens and their estimated cost, summed over sessions; models without a price are named with their tokens counted,
 * and sessions whose harness reported no counts are counted separately.
 */
export interface UsageTotals {
  sessions: number;
  unreported: number;
  input: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
  reasoning: number;
  cost: Cost;
  unpriced: string[];
}

export const emptyTotals = (): UsageTotals => ({ sessions: 0, unreported: 0, input: 0, cacheRead: 0, cacheWrite: 0, output: 0, reasoning: 0, cost: { min: 0, max: 0 }, unpriced: [] });

/** Adds one session's tokens and cost to `totals`. */
export function addSession(totals: UsageTotals, session: SessionUsage, table: PriceTable, when?: string): UsageTotals {
  totals.sessions++;
  if (session.unreported) {
    totals.unreported++;
    return totals;
  }
  for (const tokens of session.models) {
    totals.input += tokens.input;
    totals.cacheRead += tokens.cacheRead;
    totals.cacheWrite += tokens.cacheWrite;
    totals.output += tokens.output;
    totals.reasoning += tokens.reasoning ?? 0;
    const priced = modelCost(tokens, table, when);
    if (priced) {
      totals.cost.min += priced.cost.min;
      totals.cost.max += priced.cost.max;
    } else if (!totals.unpriced.includes(tokens.model)) {
      totals.unpriced.push(tokens.model);
    }
  }
  return totals;
}

/** Sums totals already made. */
export function addTotals(totals: UsageTotals, more: UsageTotals): UsageTotals {
  totals.sessions += more.sessions;
  totals.unreported += more.unreported;
  totals.input += more.input;
  totals.cacheRead += more.cacheRead;
  totals.cacheWrite += more.cacheWrite;
  totals.output += more.output;
  totals.reasoning += more.reasoning;
  totals.cost.min += more.cost.min;
  totals.cost.max += more.cost.max;
  for (const model of more.unpriced) if (!totals.unpriced.includes(model)) totals.unpriced.push(model);
  return totals;
}

/** The share of an account's weekly quota a review used, as its sessions reported it: from its lowest to its highest. */
export interface QuotaUse { account: string; start: number; end: number }

/**
 * Per account (or harness, for a session on the host's own login), the weekly quota from the lowest share any session
 * first reported to the highest any last reported.
 * shortcut: a quota week that resets during the review reads as its whole span; split by `resetsAt` if that happens.
 */
export function quotaUse(sessions: readonly SessionUsage[]): QuotaUse[] {
  const byAccount = new Map<string, QuotaUse>();
  for (const session of sessions) {
    if (!session.weeklyQuota) continue;
    const account = session.account ?? session.harness;
    const current = byAccount.get(account);
    byAccount.set(account, {
      account,
      start: Math.min(current?.start ?? Infinity, session.weeklyQuota.start),
      end: Math.max(current?.end ?? -Infinity, session.weeklyQuota.end),
    });
  }
  return [...byAccount.values()];
}
