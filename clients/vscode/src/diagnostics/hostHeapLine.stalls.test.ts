import { describe, expect, it } from "vitest";
import { hostHeapLine } from "./hostHeapLine";

const base = { stats: () => ({ used_heap_size: 1, heap_size_limit: 2 }), largest: () => [], newest: async () => undefined };

describe("hostHeapLine stalls", () => {
  it("regression: appends the recent host stalls after the snapshot, joined with ` · `", async () => {
    const line = await hostHeapLine("/s", { ...base, stalls: () => "2 recent host stalls: 9000ms@t top: a (u:1) 5ms; 3000ms@t2 (no profile)" });
    expect(line.endsWith("· snapshot=none · 2 recent host stalls: 9000ms@t top: a (u:1) 5ms; 3000ms@t2 (no profile)")).toBe(true);
  });

  it("adds nothing (no trailing separator) when there are no stalls", async () => {
    const line = await hostHeapLine("/s", { ...base, stalls: () => "" });
    expect(line.endsWith("snapshot=none")).toBe(true);
  });
});
