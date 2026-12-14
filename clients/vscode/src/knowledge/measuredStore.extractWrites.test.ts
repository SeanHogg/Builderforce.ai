import { expect, it, vi } from "vitest";
import type { KnowledgeStore } from "@seanhogg/builderforce-memory/knowledge";
import { measuredStore } from "./measuredStore";

it("regression: scan extract writes commit in order before yielding the host", async () => {
  const events: string[] = [];
  let resume!: () => void;
  const turn = new Promise<void>(resolve => { resume = resolve; });
  const pause = vi.fn(async () => { events.push("pause"); await turn; });
  const store = measuredStore({
    async putExtracted(hash: string) { events.push(hash); },
  } as unknown as KnowledgeStore, undefined, pause);
  const first = store.putExtracted!("a", []).then(() => events.push("done"));
  const second = store.putExtracted!("b", []);
  await Promise.resolve();
  expect(events).toEqual(["a", "b", "pause", "pause"]);
  resume();
  await Promise.all([first, second]);
  expect(events.at(-1)).toBe("done");
});

it("propagates an extract write failure before yielding", async () => {
  const failure = new Error("store closed");
  const pause = vi.fn(async () => undefined);
  const store = measuredStore({
    async putExtracted() { throw failure; },
  } as unknown as KnowledgeStore, undefined, pause);
  await expect(store.putExtracted!("a", [])).rejects.toBe(failure);
  expect(pause).not.toHaveBeenCalled();
});
