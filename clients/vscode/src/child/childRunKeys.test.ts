import { expect, it } from "vitest";
import { createChildRuns } from "./childRuns";

it("regression: independent child registries never share a Brain cell, even for matching display handles", () => {
  const brief = { rootChatId: 11, ownerKey: 11, ownerName: "Owner", label: "Read a file",
    agent: { ref: "reader", name: "Reader" }, depth: 1 };
  const first = createChildRuns().register(brief);
  const second = createChildRuns().register(brief);
  if ("error" in first || "error" in second) throw new Error("unexpected refusal");
  expect(first.lineage.handle).toBe(second.lineage.handle);
  expect(first.key).not.toBe(second.key);
});
