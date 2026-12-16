import { describe, expect, it } from "vitest";
import type { ChildView } from "../child/childRuns";
import { createChildRuns } from "../child/childRuns";
import { mapChildList } from "./agentWorldSources";

const child = (key: number, extra: Partial<ChildView> = {}): ChildView => ({ key, handle: `h${key}`, name: `worker ${key}`, label: "", owner: "me", ownerKey: 5, depth: 1, ...extra });

describe("a review run's crew in the Agent World", () => {
  it("regression: a review or verify child joins as crew (it walks in at the city gate); a code child or one with no role does not", () => {
    const { bodies } = mapChildList([child(-1, { role: "review" }), child(-2, { role: "verify" }), child(-3, { role: "code" }), child(-4)], new Set());
    expect(bodies.map((body) => (body.type === "agent.joined" ? [body.agentId, body.crew === true] : null))).toEqual([
      ["child:-1", true], ["child:-2", true], ["child:-3", false], ["child:-4", false],
    ]);
  });

  it("regression: the child registry keeps the slice's role and the panel's view carries it", () => {
    const runs = createChildRuns();
    const registered = runs.register({ rootChatId: 10, ownerKey: 10, ownerName: "me", label: "check the diff", agent: { ref: "subagent:qa", name: "QA" }, depth: 1, role: "review" });
    expect("error" in registered).toBe(false);
    expect(runs.viewsIn(10).map((view) => view.role)).toEqual(["review"]);
  });
});
