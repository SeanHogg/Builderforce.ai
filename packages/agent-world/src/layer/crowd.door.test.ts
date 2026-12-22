import { describe, expect, it } from "vitest";
import { atDoor, crowdPositions } from "./crowd.js";
import type { LayerAgent } from "./types.js";

const agent = (id: string, focus?: string): LayerAgent => ({ id, ...(focus ? { focus } : {}) }) as LayerAgent;

describe("atDoor", () => {
  it("spreads sideways to the way the door faces", () => {
    expect(atDoor({ x: 0, z: 5 }, { x: 0, z: 0 }, 1)).toEqual({ x: -1, z: 5 });
    expect(atDoor({ x: 5, z: 0 }, { x: 0, z: 0 }, 1)).toEqual({ x: 5, z: 1 });
  });

  it("a door on its own centre spreads along x", () => {
    expect(atDoor({ x: 2, z: 3 }, { x: 2, z: 3 }, 0.5)).toEqual({ x: 2.5, z: 3 });
  });
});

describe("crowdPositions at a place's door (mockup M:1874-1882)", () => {
  it("regression: agents sharing a door stand ON it in a row across it, facing the place", () => {
    const slot = { id: "kiosk", x: 0, y: 0, z: 5, look: { x: 0, z: 0 } };
    const poses = crowdPositions([agent("a", "kiosk"), agent("b", "kiosk")], [slot], { spacing: 1 });
    expect(poses.map((pose) => [pose.x, pose.z])).toEqual([[0.5, 5], [-0.5, 5]]);
    // The place's centre is at −Z from the door: yaw 0 faces −Z.
    for (const pose of poses) expect(pose.yaw).toBeCloseTo(0);
  });

  it("a slot without `look` keeps the mark's offset stand", () => {
    const [pose] = crowdPositions([agent("a", "m")], [{ id: "m", x: 0, y: 0, z: 0 }], { anchorOffset: { x: 1, y: 0, z: 1 } });
    expect([pose!.x, pose!.z]).toEqual([1, 1]);
  });
});
