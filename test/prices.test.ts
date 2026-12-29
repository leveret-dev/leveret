import { describe, expect, it } from "vitest";
import { addSession, DEFAULT_PRICES, emptyTotals, modelCost, modelPrice, quotaUse, type PriceTable } from "../src/app/prices.js";

const table: PriceTable = {
  flat: { input: 4, cacheRead: 0.2, cacheWrite: 8, output: 20 },
  tiered: { input: 1, cacheRead: 0.1, cacheWrite: 2, output: 5, longContext: { above: 100_000, input: 2, cacheRead: 0.2, cacheWrite: 4, output: 10 } },
};
const tokens = { input: 1_000_000, cacheRead: 1_000_000, cacheWrite: 1_000_000, output: 1_000_000 };

describe("modelCost", () => {
  it("prices each kind of token at its own price", () => {
    expect(modelCost({ model: "flat", ...tokens }, table)).toEqual({ cost: { min: 32.2, max: 32.2 }, tier: "standard" });
  });

  it("prices a largest prompt within the threshold at the standard prices, and one above it as the range up to the long-context prices", () => {
    expect(modelCost({ model: "tiered", ...tokens, peakContext: 100_000 }, table)).toEqual({ cost: { min: 8.1, max: 8.1 }, tier: "standard" });
    expect(modelCost({ model: "tiered", ...tokens, peakContext: 100_001 }, table)).toEqual({ cost: { min: 8.1, max: 16.2 }, tier: "long" });
  });

  it("finds a dated or suffixed model name under its plain name, and never an inherited property", () => {
    expect(modelCost({ model: "flat-20251001", ...tokens }, table)?.cost).toEqual({ min: 32.2, max: 32.2 });
    expect(modelCost({ model: "flat[1m]", ...tokens }, table)?.cost).toEqual({ min: 32.2, max: 32.2 });
    expect(modelCost({ model: "flat-2026-04-23", ...tokens }, table)?.cost).toEqual({ min: 32.2, max: 32.2 });
    for (const model of ["constructor", "toString", "__proto__"]) expect(modelCost({ model, ...tokens }, table)).toBeUndefined();
  });

  it("rules the long tier out by a window within the threshold, and otherwise gives both tiers' range", () => {
    expect(modelCost({ model: "tiered", ...tokens, contextWindow: 100_000 }, table)?.tier).toBe("standard");
    expect(modelCost({ model: "tiered", ...tokens, contextWindow: 1_000_000 }, table)).toEqual({ cost: { min: 8.1, max: 16.2 }, tier: "not reported" });
    expect(modelCost({ model: "tiered", ...tokens }, table)).toEqual({ cost: { min: 8.1, max: 16.2 }, tier: "not reported" });
  });

  it("bounds an unknown tier per kind of token, whichever tier an override makes cheaper", () => {
    const odd: PriceTable = { odd: { input: 4, cacheRead: 0, cacheWrite: 0, output: 1, longContext: { above: 100, input: 2, cacheRead: 0, cacheWrite: 0, output: 3 } } };
    expect(modelCost({ model: "odd", input: 1_000_000, cacheRead: 0, cacheWrite: 0, output: 1_000_000 }, odd)).toEqual({ cost: { min: 3, max: 7 }, tier: "not reported" });
    expect(modelCost({ model: "odd", input: 1_000_000, cacheRead: 0, cacheWrite: 0, output: 0, peakContext: 101 }, odd)).toEqual({ cost: { min: 2, max: 4 }, tier: "long" });
  });

  it("prices a session whose prompt tokens together stay within the threshold at the standard prices", () => {
    expect(modelCost({ model: "tiered", input: 50_000, cacheRead: 40_000, cacheWrite: 10_000, output: 1_000_000 }, table)).toEqual({ cost: { min: 5.074, max: 5.074 }, tier: "standard" });
    expect(modelCost({ model: "tiered", input: 50_000, cacheRead: 40_000, cacheWrite: 10_001, output: 0 }, table)?.tier).toBe("not reported");
  });

  it("leaves a model the table does not name unpriced", () => {
    expect(modelCost({ model: "harness default (claude)", ...tokens }, table)).toBeUndefined();
  });

  it("ships a price for each model production routes name, every one above zero", () => {
    for (const model of ["claude-opus-5-5", "gpt-6.2-sol", "gpt-6-luna"]) expect(DEFAULT_PRICES[model]).toBeDefined();
    for (const [model, prices] of Object.entries(DEFAULT_PRICES)) {
      for (const value of [prices.input, prices.cacheRead, prices.cacheWrite, prices.output]) expect(value, model).toBeGreaterThan(0);
      if (prices.longContext) {
        const { longContext } = prices;
        for (const key of ["input", "cacheRead", "cacheWrite", "output"] as const) expect(longContext[key], `${model} ${key}`).toBeGreaterThan(prices[key]);
      }
      if (prices.changes) {
        let prev = "";
        for (const change of prices.changes) {
          expect(change.from, model).toMatch(/^\d{4}-\d{2}-\d{2}$/);
          expect(change.from > prev, `${model} changes sorted`).toBe(true);
          prev = change.from;
          for (const value of [change.input, change.cacheRead, change.cacheWrite, change.output]) expect(value, `${model}@${change.from}`).toBeGreaterThan(0);
        }
      }
    }
  });

  it("applies scheduled Gemini price changes on 2027-01-01 and 2027-01-12 by UTC date", () => {
    // Gemini 3.8 / 3.6 Flash double on 2027-01-01 UTC
    for (const model of ["gemini-3.8-flash", "gemini-3.6-flash"]) {
      expect(modelPrice(model, DEFAULT_PRICES, "2026-12-31T23:59:59Z")).toMatchObject({ input: 0.75, cacheRead: 0.075, cacheWrite: 0.75, output: 3.75 });
      expect(modelPrice(model, DEFAULT_PRICES, "2027-01-01T00:30:00+02:00")).toMatchObject({ input: 0.75, cacheRead: 0.075, cacheWrite: 0.75, output: 3.75 });
      expect(modelPrice(model, DEFAULT_PRICES, "2027-01-01T00:00:00Z")).toMatchObject({ input: 1.5, cacheRead: 0.15, cacheWrite: 1.5, output: 7.5 });
    }
    // Gemini 4 cache writes move to 1.25x input on 2027-01-12 UTC
    for (const [model, before, after] of [
      ["gemini-4-neon", 3, 3.75],
      ["gemini-4-carbon", 4, 5],
      ["gemini-4-hydrogen", 1.5, 1.875],
    ] as const) {
      expect(modelPrice(model, DEFAULT_PRICES, "2027-01-11T23:59:59Z")?.cacheWrite).toBe(before);
      expect(modelPrice(model, DEFAULT_PRICES, "2027-01-12T00:00:00Z")?.cacheWrite).toBe(after);
    }
  });
});

describe("addSession", () => {
  it("sums tokens and cost over sessions and models, and names each unpriced model once", () => {
    const totals = emptyTotals();
    addSession(totals, { harness: "claude", models: [{ model: "flat", input: 10, cacheRead: 20, cacheWrite: 30, output: 40, reasoning: 5 }, { model: "mystery", input: 1, cacheRead: 0, cacheWrite: 0, output: 1 }] }, table);
    addSession(totals, { harness: "codex", models: [{ model: "mystery", input: 1, cacheRead: 0, cacheWrite: 0, output: 1 }] }, table);
    addSession(totals, { harness: "codex", models: [{ model: "flat", input: 0, cacheRead: 0, cacheWrite: 0, output: 0 }], unreported: true }, table);
    expect(totals).toEqual({
      sessions: 3, unreported: 1, input: 12, cacheRead: 20, cacheWrite: 30, output: 42, reasoning: 5,
      cost: { min: (10 * 4 + 20 * 0.2 + 30 * 8 + 40 * 20) / 1e6, max: (10 * 4 + 20 * 0.2 + 30 * 8 + 40 * 20) / 1e6 },
      unpriced: ["mystery"],
    });
  });
});

describe("quotaUse", () => {
  it("spans each account's lowest first share to its highest last share, and skips sessions that report none", () => {
    expect(quotaUse([
      { harness: "claude", account: "max", models: [], weeklyQuota: { start: 0.73, end: 0.75 } },
      { harness: "claude", account: "max", models: [], weeklyQuota: { start: 0.72, end: 0.73 } },
      { harness: "claude", models: [], weeklyQuota: { start: 0.1, end: 0.1 } },
      { harness: "codex", models: [] },
    ])).toEqual([{ account: "max", start: 0.72, end: 0.75 }, { account: "claude", start: 0.1, end: 0.1 }]);
  });
});
