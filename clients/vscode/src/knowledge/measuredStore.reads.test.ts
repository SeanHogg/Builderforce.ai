import { expect, it, vi } from "vitest";
import type { KnowledgeStore } from "@seanhogg/builderforce-memory/knowledge";
import { measuredStore } from "./measuredStore";

it("regression: cached reads and extract writes share the same host yield budget", async () => {
  const pause = vi.fn(async () => {});
  const rows: never[] = [];
  const store = measuredStore({
    async getExtracted() { return rows; },
    async putExtracted() {},
  } as unknown as KnowledgeStore, undefined, pause);
  expect(await store.getExtracted!("hash")).toBe(rows);
  await store.putExtracted!("hash", rows);
  expect(pause).toHaveBeenCalledTimes(2);
});
