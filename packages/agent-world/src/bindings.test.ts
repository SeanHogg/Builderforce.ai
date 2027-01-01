import { describe, expect, it } from "vitest";
import { boundPlace, focusText, isPiecePlace, roomBindings, standAtBindings, worldPiecePlace, type WorldBinding } from "./bindings.js";
import { foldProtocol } from "./reduceAgents.js";
import { replayPlaceRef, worldMeetingPlace, worldObjectPlace, worldPersonId, worldSessionPlace } from "./replayPage.js";
import { initialWorld } from "./worldModel.js";

const bindings: WorldBinding[] = [
  { pieceId: "desk-1", kind: "person", refId: "u1" },
  { pieceId: "desk-2", kind: "agent", refId: "agent-7" },
  { pieceId: "room-1", kind: "meeting", refId: "m1" },
  { pieceId: "room-2", kind: "session", refId: "s1" },
];

describe("a room design's bindings", () => {
  const design = { furniture: [{ id: "desk-1", binding: { kind: "person" as const, id: "u1" } }, { id: "plant-1" }, { id: "room-1", binding: { kind: "meeting" as const, id: "m1" } }] };

  it("are its bound pieces, each as a place on the stage", () => {
    expect(roomBindings(design)).toEqual([
      { pieceId: worldPiecePlace("desk-1"), kind: "person", refId: "u1" },
      { pieceId: worldPiecePlace("room-1"), kind: "meeting", refId: "m1" },
    ]);
    expect(roomBindings(undefined)).toEqual([]);
    expect(roomBindings({ furniture: [{ id: "plant-1" }] })).toEqual([]);
  });

  it("stand people and a meeting's guests at their pieces", () => {
    const bound = roomBindings(design);
    expect(boundPlace({ agentId: worldPersonId("u1") }, bound)).toBe("piece:desk-1");
    expect(boundPlace({ agentId: "agent-7", place: worldMeetingPlace("m1") }, bound)).toBe("piece:room-1");
  });

  it("a piece is a place and not a word to read", () => {
    expect(isPiecePlace(worldPiecePlace("a"))).toBe(true);
    expect(focusText(worldPiecePlace("a"))).toBeUndefined();
    expect(focusText("src/a.ts")).toBe("src/a.ts");
    expect(focusText(undefined)).toBeUndefined();
  });
});

describe("boundPlace", () => {
  it("stands a person and an agent at the piece bound to them", () => {
    expect(boundPlace({ agentId: worldPersonId("u1") }, bindings)).toBe("desk-1");
    expect(boundPlace({ agentId: "agent-7" }, bindings)).toBe("desk-2");
  });

  it("a person's id and an agent's id never stand in for each other", () => {
    expect(boundPlace({ agentId: "u1" }, bindings)).toBeUndefined();
    expect(boundPlace({ agentId: worldPersonId("agent-7") }, bindings)).toBeUndefined();
  });

  it("the room bound to the meeting or session wins over the actor's desk", () => {
    expect(boundPlace({ agentId: worldPersonId("u1"), place: worldMeetingPlace("m1") }, bindings)).toBe("room-1");
    expect(boundPlace({ agentId: worldPersonId("u1"), place: worldSessionPlace("s1") }, bindings)).toBe("room-2");
  });

  it("a meeting no room is bound to leaves the actor at their desk, or where the World places them", () => {
    expect(boundPlace({ agentId: worldPersonId("u1"), place: worldMeetingPlace("other") }, bindings)).toBe("desk-1");
    expect(boundPlace({ agentId: "nobody", place: worldMeetingPlace("other") }, bindings)).toBeUndefined();
  });

  it("any other place or file is today's placement", () => {
    expect(boundPlace({ agentId: "agent-7", place: worldObjectPlace("o1") }, bindings)).toBe("object:o1");
    expect(boundPlace({ agentId: "agent-7", place: "src/a.ts" }, bindings)).toBe("src/a.ts");
    expect(boundPlace({ agentId: "agent-7" }, [])).toBeUndefined();
  });
});

describe("standAtBindings", () => {
  const joined = (agentId: string) => ({ type: "agent.joined", agentId, role: "x", source: "chat" }) as const;
  const world = [joined("agent-7"), joined("free")].reduce((state, body, i) => foldProtocol(state, body, { seq: i + 1, ts: 1 }), initialWorld());

  it("moves only who is bound, and keeps the rest of the world", () => {
    const placed = standAtBindings(world, bindings);
    expect(placed.agents.map(({ id, focus }) => [id, focus])).toEqual([["agent-7", "desk-2"], ["free", undefined]]);
    expect(placed.files).toBe(world.files);
    expect(placed.agents[1]).toBe(world.agents[1]);
  });

  it("regression: a run stands at the desk of the agent it works as, and its own desk comes first", () => {
    const run = (agentRef?: string) => foldProtocol(initialWorld(), { ...joined("chat:3"), ...(agentRef ? { agentRef } : {}) }, { seq: 1, ts: 1 });
    expect(standAtBindings(run("agent-7"), bindings).agents[0]!.focus).toBe("desk-2");
    expect(standAtBindings(run("agent-7"), [...bindings, { pieceId: "desk-3", kind: "agent", refId: "chat:3" }]).agents[0]!.focus).toBe("desk-3");
    const unnamed = run();
    expect(standAtBindings(unnamed, bindings)).toBe(unnamed);
    // A person's desk is never an agent's, whatever the agent is called.
    expect(boundPlace({ agentId: "chat:3", agentRef: "u1" }, bindings)).toBeUndefined();
  });

  it("with no bindings it is the same world", () => {
    expect(standAtBindings(world, [])).toBe(world);
  });

  it("an agent in a meeting with no bound room is not sent to an id the stage does not know", () => {
    const met = foldProtocol(world, { type: "agent.tool", agentId: "free", tool: "meeting", phase: "start", place: worldMeetingPlace("m9") }, { seq: 3, ts: 2 });
    expect(standAtBindings(met, []).agents.find((agent) => agent.id === "free")).not.toHaveProperty("focus");
  });
});

describe("replayPlaceRef", () => {
  it("reads back the meeting or session a place names", () => {
    expect(replayPlaceRef(worldMeetingPlace("m1"))).toEqual({ kind: "meeting", refId: "m1" });
    expect(replayPlaceRef(worldSessionPlace("s1"))).toEqual({ kind: "session", refId: "s1" });
    expect(replayPlaceRef("object:o1")).toBeUndefined();
  });
});
