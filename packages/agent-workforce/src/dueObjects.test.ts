import { describe, expect, it } from "vitest";
import { resolveDueObjects, unsupportedLine } from "./dueObjects.js";

describe("resolveDueObjects", () => {
  const ids = ["sales", "writer"];
  it("regression: a card seated from a manifest agent resolves through its manifest:<id> ref", () => {
    const result = resolveDueObjects([{ id: "o1", kind: "agent", content: { agentRef: "manifest:sales", title: "Sales", description: "Chase leads" } }], ids);
    expect(result.agents).toEqual([{ objectId: "o1", agentId: "sales", brief: "Chase leads" }]);
    expect(result.unsupported).toEqual([]);
  });
  it("falls back to the card's name or bare ref (case-insensitive) and to a title brief", () => {
    const byName = resolveDueObjects([{ id: "o2", kind: "agent", content: { agentRef: "roster-9", agentName: "Writer", title: "Writer" } }], ids);
    expect(byName.agents).toEqual([{ objectId: "o2", agentId: "writer", brief: 'Run "Writer" as scheduled.' }]);
    const byRef = resolveDueObjects([{ id: "o5", kind: "agent", content: { agentRef: "Sales", title: "Sales rep" } }], ids);
    expect(byRef.agents[0]?.agentId).toBe("sales");
  });
  it("names every due object that cannot run, with the place it would have run", () => {
    const result = resolveDueObjects([
      { id: "o3", kind: "note", content: { title: "Digest" } },
      { id: "o4", kind: "agent", content: { agentRef: "manifest:ghost", title: "Ghost" } },
      { id: "o6", kind: "agent", content: { agentName: "Nobody" } },
    ], ids);
    expect(result.agents).toEqual([]);
    expect(result.unsupported.map((entry) => unsupportedLine(entry, "the container"))).toEqual([
      "Digest: a note card has nothing to run in the container",
      "Ghost: no agent of the workforce matches this card",
      "Nobody: no agent of the workforce matches this card",
    ]);
    expect(unsupportedLine(result.unsupported[0]!, "the cloud")).toBe("Digest: a note card has nothing to run in the cloud");
  });
  it("titles an untitled card by its id", () => {
    expect(resolveDueObjects([{ id: "o7", kind: "note", content: null }], ids).unsupported[0]?.title).toBe("o7");
  });
});
