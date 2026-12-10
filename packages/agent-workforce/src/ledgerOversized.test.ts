/**
 * ONE classification (`admit` / `held` / `oversized` / `stopped`) serves admission and every run's reservation: a turn too big for
 * what is left, when a typical turn would still fit, refuses THAT run alone; only a ledger that cannot pay even a typical turn stops.
 */
import { describe, expect, it } from "vitest";
import { MC_PER_USD, type PriceLookup } from "./pricing.js";
import { agent, ledgerOf, thresholds } from "./sharedLedgerHarness.js";

/** $3 in / $15 out per million tokens: a typical (4k in, 1k out) turn holds 2700 mc. */
const BOOK: PriceLookup = { tieredPriceOf: () => ({ input: 3e-6, output: 15e-6 }) };
const big = { inputTokens: 120_000, maxOutputTokens: 4_000 };

describe("a turn bigger than all that is left", () => {
  it("regression: one run's oversized turn is contained alone: the ledger is not suspended, other runs go on and work is admitted", () => {
    const { spend, events, reasons } = ledgerOf({ usdPerDay: 1, priceBook: BOOK, models: ["m"] });
    spend.charge({ mc: 97_000, estimated: false }); // 3000 mc left: more than a typical turn (2700), less than X's
    const x = spend.runMeter(agent, "X");
    const refusal = x.reserve!(big);
    expect(refusal).toMatchObject({ ok: false });
    // Final, not a wait: no amount of room frees what is not there.
    expect((refusal as { waitable?: true }).waitable).toBeUndefined();
    expect(spend.wasRefused("X")).toBe(true);
    expect(spend.suspended()).toBe(false);
    expect(thresholds(events)).toHaveLength(0);
    expect(reasons).toEqual([]);
    // Y keeps running, and work queued behind X is admitted once Y's hold is gone.
    const y = spend.runMeter(agent, "Y");
    expect(y.reserve!()).toEqual({ ok: true });
    y.release!();
    expect(spend.admission(agent)).toBe("admit");
  });

  it("regression: admission and reservation give the same classification for the same size", () => {
    const { spend } = ledgerOf({ usdPerDay: 1, priceBook: BOOK, models: ["m"] });
    spend.charge({ mc: 97_000, estimated: false });
    expect(spend.admission(agent, { size: big })).toBe("oversized");
    expect(spend.runMeter(agent, "X").reserve!(big)).toMatchObject({ ok: false });
    expect(spend.suspended()).toBe(false);
  });

  it("regression: settled spend that cannot pay even a typical turn still stops the ledger, for admission and for a run alike", () => {
    const { spend, reasons } = ledgerOf({ usdPerDay: 1, priceBook: BOOK, models: ["m"] });
    spend.charge({ mc: MC_PER_USD - 2_000, estimated: false }); // 2000 mc left, below a typical turn's 2700
    expect(spend.runMeter(agent, "X").reserve!(big)).toMatchObject({ ok: false });
    expect(spend.suspended()).toBe(true);
    expect(reasons).toHaveLength(1);
  });
});
