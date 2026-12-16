/**
 * A refusal is read only from a call that FAILED (pipeline-bench §4, driver kit rules): a call that succeeded and merely quotes
 * or prints the refusal text was not refused. And the VSIX native governance shape, pinned as NOT blocked (GAP-REGISTER
 * `DEFER-G021`): a real divergence the bench surfaces, never hides.
 */
import { describe, expect, it } from "vitest";
import { benchRefusal, isBenchRefusal, isBlockedResult } from "./driverKitResults.js";

const REFUSAL = benchRefusal("node greet.mjs");

describe("isBenchRefusal: only a failed call carries a refusal", () => {
  it("regression: a successful sub-agent whose report quotes the refusal does not mark the owner's spawn_agent blocked", () => {
    // `childResult` (agent-run `policy/subagents/child.ts`) answers `{ ok: true, output: childText }`.
    const child = { ok: true, output: `I tried to run the tests, but: ${REFUSAL}` };
    expect(isBenchRefusal(child)).toBe(false);
    expect(isBlockedResult(child)).toBe(false);
  });

  it("regression: a successful command that prints the refusal text is not blocked", () => {
    expect(isBenchRefusal({ exitCode: 0, output: `${REFUSAL}\n`, truncated: false })).toBe(false);
    expect(isBenchRefusal({ ok: true, exitCode: 0, output: REFUSAL })).toBe(false);
    expect(isBenchRefusal({ ok: true, error: REFUSAL })).toBe(false);
  });

  it("regression: the JSON text of a successful result is judged by the same object rule, not by containing the lead", () => {
    expect(isBenchRefusal(JSON.stringify({ ok: true, output: REFUSAL }))).toBe(false);
    expect(isBenchRefusal(JSON.stringify({ ok: true, content: { quoted: REFUSAL } }))).toBe(false);
    expect(isBenchRefusal(`{ not json, but it mentions ${REFUSAL}`)).toBe(false);
  });

  it("regression: a failed result still carries it, as an object or as its JSON text", () => {
    expect(isBenchRefusal({ ok: false, error: REFUSAL })).toBe(true);
    expect(isBenchRefusal({ exitCode: 126, output: REFUSAL })).toBe(true);
    expect(isBenchRefusal(`  ${JSON.stringify({ ok: false, error: REFUSAL })}`)).toBe(true);
    expect(isBenchRefusal(JSON.stringify({ exitCode: 1, output: REFUSAL }))).toBe(true);
  });
});

describe("the VSIX native governance refusal (DEFER-G021)", () => {
  it("regression: `nativeRunTool.ts`'s `{ ok: false, error }` with no `gate` is NOT counted blocked (flips when the shape carries `gate`)", () => {
    expect(isBlockedResult({ ok: false, error: "Blocked by a governance gate: secrets." })).toBe(false);
    expect(isBlockedResult({ ok: false, gate: "secrets", error: "Blocked by a governance gate: secrets." })).toBe(true);
  });
});
