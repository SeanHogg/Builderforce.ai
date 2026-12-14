// @vitest-environment jsdom
/**
 * The running total never passes an estimate off as a measurement: once a turn with no known price is counted, the header
 * shows "≈" and the localized word; and the stop banner says which cap (the day's or the month's) stopped the workforce.
 */
import { describe, expect, it } from "vitest";
import type { WorkforceEvent, WorkforceEventBody } from "@builderforce/agent-workforce";
import { budgetNotice } from "./budgetNotice.js";
import { DEFAULT_WORLD_LABELS } from "./workforceLabels.js";
import { createWorldStore, initialWorld, reduceWorld, type WorldEventSource } from "./state.js";
import { mountWorkforceControls as mountAgentWorld } from "./workforceControls.js";

const ORG = { name: "Capped", autonomy: "supervised" as const, budget: { usdPerDay: 2 }, departments: [], agents: [{ id: "writer", role: "writer", tools: [], triggers: [], lead: false, executive: false }] };

/** `seq` must rise across events folded into ONE state: the reducer ignores an event at or before the last seq (a replay). */
const body = (event: WorkforceEventBody, seq = 1): WorkforceEvent => ({ ...event, seq, ts: seq }) as WorkforceEvent;

function mount(labels = {}) {
  let seq = 0;
  const listeners = new Set<(event: WorkforceEvent) => void>();
  const source: WorldEventSource & { emit(event: WorkforceEventBody): void } = {
    history: () => [],
    subscribe: (listener) => (listeners.add(listener), () => listeners.delete(listener)),
    emit(event) {
      const stamped = { ...event, seq: ++seq, ts: seq } as WorkforceEvent;
      for (const listener of listeners) listener(stamped);
    },
  };
  const parent = document.createElement("div");
  document.body.append(parent);
  mountAgentWorld(parent, { store: createWorldStore(source, ORG), actions: {}, locale: "en-US", schedule: (render) => render(), labels });
  return { source, parent };
}

describe("the running total's estimate marker", () => {
  it("regression: budget.updated carries estimated into the state", () => {
    expect(reduceWorld(initialWorld(ORG), body({ type: "budget.updated", spentMc: 5, capMc: 10, estimated: true }))).toMatchObject({ spentEstimated: true });
    expect(reduceWorld(initialWorld(ORG), body({ type: "budget.updated", spentMc: 5, capMc: 10 }))).toMatchObject({ spentEstimated: false });
  });

  it("regression: the header marks an estimated total with ≈ and the localized word, and a measured one with neither", () => {
    const { source, parent } = mount({ spentEstimated: "estimado" });
    source.emit({ type: "budget.updated", spentMc: 248_160, capMc: 200_000 });
    expect(parent.querySelector(".bfw-spend")!.textContent).toBe("Spent $2.4816 of $2.00 today");
    source.emit({ type: "budget.updated", spentMc: 248_160, capMc: 200_000, estimated: true });
    expect(parent.querySelector(".bfw-spend")!.textContent).toBe("≈ Spent $2.4816 of $2.00 today (estimado)");
  });

  it("has an English default for the label", () => {
    expect(DEFAULT_WORLD_LABELS.spentEstimated).toBe("estimated");
  });
});

describe("the stop banner names the cap", () => {
  it("regression: a monthly stop is a monthly notice and keeps the day's header figures", () => {
    const afterUpdate = reduceWorld(initialWorld(ORG), body({ type: "budget.updated", spentMc: 5_000, capMc: 200_000 }));
    const state = reduceWorld(afterUpdate, body({ type: "budget.threshold.reached", spentMc: 3_000_000, capMc: 3_000_000, cap: "month" }, 2));
    expect(state).toMatchObject({ budgetReached: true, budgetCap: "month", spentMc: 5_000, capMc: 200_000 });
    expect(budgetNotice(state, DEFAULT_WORLD_LABELS)).toBe(DEFAULT_WORLD_LABELS.budgetReachedMonth);
  });

  it("picks the day's or the month's words, estimated or measured", () => {
    expect(budgetNotice({ budgetCap: "day", budgetEstimated: false }, DEFAULT_WORLD_LABELS)).toBe(DEFAULT_WORLD_LABELS.budgetReached);
    expect(budgetNotice({ budgetCap: "day", budgetEstimated: true }, DEFAULT_WORLD_LABELS)).toBe(DEFAULT_WORLD_LABELS.budgetReachedEstimated);
    expect(budgetNotice({ budgetCap: "month", budgetEstimated: true }, DEFAULT_WORLD_LABELS)).toBe(DEFAULT_WORLD_LABELS.budgetReachedMonthEstimated);
    expect(DEFAULT_WORLD_LABELS.budgetReachedMonth).not.toBe(DEFAULT_WORLD_LABELS.budgetReached);
  });

  it("regression: a stop clears when a later update shows THAT cap's bucket back under it, not another bucket, and not a late settlement", () => {
    const stopped = (cap?: "month") => reduceWorld(initialWorld(ORG), body({ type: "budget.threshold.reached", spentMc: 100, capMc: 100, ...(cap ? { cap } : {}) }, 1));
    // The month stop survives an update that only shows the day under its cap.
    expect(reduceWorld(stopped("month"), body({ type: "budget.updated", spentMc: 5, capMc: 100, monthSpentMc: 100, monthCapMc: 100 }, 2))).toMatchObject({ budgetReached: true });
    // ...and ends with one that shows the month under its cap.
    expect(reduceWorld(stopped("month"), body({ type: "budget.updated", spentMc: 5, capMc: 100, monthSpentMc: 5, monthCapMc: 100 }, 2))).toMatchObject({ budgetReached: false });
    // A day stop ends when the day is back under its cap (a new day)...
    expect(reduceWorld(stopped(), body({ type: "budget.updated", spentMc: 5, capMc: 100 }, 2))).toMatchObject({ budgetReached: false });
    // ...but not for a settlement that landed after the stop.
    expect(reduceWorld(stopped(), body({ type: "budget.updated", spentMc: 90, capMc: 100, stopped: true }, 2))).toMatchObject({ budgetReached: true });
  });

  it("regression: the feed line for a monthly stop says monthly", () => {
    const { source, parent } = mount();
    source.emit({ type: "budget.threshold.reached", spentMc: 3_000_000, capMc: 3_000_000, cap: "month" });
    expect(parent.textContent).toContain(DEFAULT_WORLD_LABELS.feed.budgetReachedMonth);
  });

  it("regression: the monthly banner is rendered in the view", () => {
    const { source, parent } = mount();
    source.emit({ type: "budget.threshold.reached", spentMc: 3_000_000, capMc: 3_000_000, cap: "month" });
    expect(parent.querySelector(".bfw-notice-warn")!.textContent).toBe(DEFAULT_WORLD_LABELS.budgetReachedMonth);
  });
});
