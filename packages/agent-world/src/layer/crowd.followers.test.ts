import { describe, expect, it } from "vitest";
import { CROWD_SPACING, FOLLOW_BEHIND } from "./constants.js";
import { crowdPositions } from "./crowd.js";
import { parentTethers } from "./tethers.js";
import type { LayerAgent } from "./types.js";

const slot = { id: "src/a.ts", x: 10, y: 0, z: 10 };

describe("crowd: followers and seats", () => {
  it("stands a sub-agent with nowhere of its own behind the agent that started it", () => {
    const agents: LayerAgent[] = [{ id: "lead", role: "r", focus: slot.id }, { id: "sub", role: "r", parentId: "lead" }];
    const [lead, sub] = crowdPositions(agents, [slot]);
    expect(Math.hypot(sub!.x - lead!.x, sub!.z - lead!.z)).toBeCloseTo(CROWD_SPACING * FOLLOW_BEHIND);
    expect(sub!.yaw).toBeCloseTo(lead!.yaw);
    expect(sub!.index).toBe(1);
  });

  it("spreads several followers side by side, and a sub-agent with its own slot stands there", () => {
    const agents: LayerAgent[] = [{ id: "lead", role: "r" }, { id: "s1", role: "r", parentId: "lead" }, { id: "s2", role: "r", parentId: "lead" }, { id: "s3", role: "r", parentId: "lead", focus: slot.id }];
    const poses = crowdPositions(agents, [slot]);
    expect(poses[1]!.x).not.toBeCloseTo(poses[2]!.x);
    expect(Math.hypot(poses[3]!.x - slot.x, poses[3]!.z - slot.z)).toBeLessThan(2);
  });

  it("follows a chain parent first, and survives a parent cycle", () => {
    const chain = crowdPositions([{ id: "c", role: "r", parentId: "b" }, { id: "b", role: "r", parentId: "a" }, { id: "a", role: "r" }], []);
    expect(chain.every((pose) => Number.isFinite(pose.x) && Number.isFinite(pose.z))).toBe(true);
    const cycle = crowdPositions([{ id: "x", role: "r", parentId: "y" }, { id: "y", role: "r", parentId: "x" }], []);
    expect(cycle).toHaveLength(2);
  });

  it("seats agents with nowhere else to stand, in order, before the grid", () => {
    const poses = crowdPositions([{ id: "a", role: "r" }, { id: "b", role: "r" }], [], { seats: [{ x: 4, z: 5, yaw: 1 }] });
    expect(poses[0]).toMatchObject({ x: 4, z: 5, yaw: 1, seated: true });
    expect(poses[1]!.seated).toBeUndefined();
  });
});

describe("parentTethers", () => {
  it("draws a line from each shown sub-agent to its parent where they stand now", () => {
    const agents: LayerAgent[] = [{ id: "lead", role: "r" }, { id: "sub", role: "r", parentId: "lead" }, { id: "orphan", role: "r", parentId: "gone" }];
    const at = new Map([["lead", { x: 0, y: 0, z: 0 }], ["sub", { x: 3, y: 0, z: 4 }], ["orphan", { x: 1, y: 0, z: 1 }]]);
    expect(parentTethers(agents, at)).toEqual([{ agentId: "sub", parentId: "lead", from: { x: 3, y: 0, z: 4 }, to: { x: 0, y: 0, z: 0 } }]);
    expect(parentTethers(agents, new Map([["lead", { x: 0, y: 0, z: 0 }], ["sub", { x: 0, y: 0, z: 0 }]]))).toEqual([]);
  });
});
