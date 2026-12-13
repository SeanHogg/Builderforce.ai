import { describe, expect, it } from "vitest";
import type { ChildView } from "../child/childRuns";
import { createAgentWorldHub } from "./agentWorldHub";
import { createChildAdapter, mapChildList } from "./childAdapter";

const child = (key: number, extra: Partial<ChildView> = {}): ChildView => ({ key, handle: `h${key}`, name: `worker ${key}`, label: "review the diff", owner: "me", ownerKey: 5, depth: 1, ...extra });

describe("childAdapter: mapChildList", () => {
  it("joins a new child under its owner with its task", () => {
    const { bodies, ids } = mapChildList([child(-1)], new Set());
    expect(bodies).toEqual([
      { type: "agent.joined", agentId: "child:-1", role: "child", name: "worker -1", parentId: "chat:5", source: "child" },
      { type: "agent.status", agentId: "child:-1", task: "review the diff" },
    ]);
    expect([...ids]).toEqual(["child:-1"]);
  });

  it("names a grandchild's parent by the owner's run key", () => {
    expect(mapChildList([child(-2, { ownerKey: -1 })], new Set()).bodies[0]).toMatchObject({ parentId: "child:-1" });
  });

  it("says nothing for a child it already knows and leaves the ones that are gone", () => {
    const { bodies } = mapChildList([child(-1)], new Set(["child:-1", "child:-2"]));
    expect(bodies).toEqual([{ type: "agent.left", agentId: "child:-2", reason: "finished" }]);
  });

  it("skips the task when the child has no label", () => {
    expect(mapChildList([child(-1, { label: "" })], new Set()).bodies).toHaveLength(1);
  });
});

describe("childAdapter: createChildAdapter", () => {
  it("tracks each chat's children across whole-list messages", () => {
    const hub = createAgentWorldHub({ log: () => undefined });
    const adapter = createChildAdapter(hub);
    adapter.handle({ type: "run.children", chatId: 5, children: [child(-1)] });
    adapter.handle({ type: "run.children", chatId: 5, children: [child(-1), child(-2)] });
    adapter.handle({ type: "run.children", chatId: 5, children: [] });
    expect(hub.history().map((event) => event.type)).toEqual(["agent.joined", "agent.status", "agent.joined", "agent.status", "agent.left", "agent.left"]);
  });

  it("ignores every other message", () => {
    const hub = createAgentWorldHub({ log: () => undefined });
    createChildAdapter(hub).handle({ type: "run.settled", chatId: 5 });
    expect(hub.history()).toEqual([]);
  });
});
