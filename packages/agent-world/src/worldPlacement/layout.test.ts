import { describe, expect, it } from "vitest";
import { WORLD_GEOMETRY } from "./constants.js";
import { STOREY_TINT, buildingCaption, layoutWorldGeometry, roofTone, storeyTint, worldSiteToken } from "./layout.js";
import { MOCKUP_WORLD } from "./mockup.fixture.js";
import type { WorldModel } from "./types.js";

const one = (over: Partial<WorldModel["districts"][number]["buildings"][number]> = {}): WorldModel => ({
  districts: [{
    id: "d", label: "d/", x: -25, z: -8,
    buildings: [{ id: "b", label: "b", layers: [
      { id: "l0", label: "L0", rooms: [{ id: "b/a.ts", label: "a.ts", editedBy: "--stage-agent-2" }] },
      { id: "l1", label: "L1", rooms: [{ id: "b/c.ts", label: "c.ts" }] },
    ], ...over }],
  }],
});

it("stands a building a person moved where they put it, with its door and its roof, and the district where it was", () => {
  const moved = layoutWorldGeometry(one({ at: [-60, 20] })), home = layoutWorldGeometry(one());
  const [building] = moved.buildings;
  expect(building!.position).toEqual([-60, home.buildings[0]!.position[1], 20]);
  expect([building!.cap.center[0], building!.cap.center[2]]).toEqual([-60, 20]);
  expect(Math.hypot(building!.door[0] + 60, building!.door[2] - 20)).toBeLessThan(WORLD_GEOMETRY.footprint);
  expect(moved.districts).toEqual(home.districts);
  expect(moved.bounds.min[0]).toBeLessThanOrEqual(-60);
});

describe("world site colours", () => {
  it("names the 1-based --stage-site-N token for a 0-based index and wraps every index into the six", () => {
    expect([0, 1, 5, 6, 7, -1, 2.9].map(worldSiteToken)).toEqual([
      "--stage-site-1", "--stage-site-2", "--stage-site-6", "--stage-site-1", "--stage-site-2", "--stage-site-6", "--stage-site-3",
    ]);
    expect(worldSiteToken(Number.NaN)).toBe("--stage-site-1");
  });

  it("caps a roof in its last editor's colour, else its own site, else its district's site", () => {
    expect(roofTone({ editedBy: "--stage-agent-1", site: 3 }, 0)).toBe("--stage-agent-1");
    expect(roofTone({ site: 3 }, 0)).toBe("--stage-site-4");
    expect(roofTone({}, 2)).toBe("--stage-site-3");
  });
});

describe("storey tint (mockup paintFloor)", () => {
  it("ranks a finding over a live edit over the blueprint state over the last editor", () => {
    expect(storeyTint({ finding: true, editing: true, editedBy: "--stage-agent-1" }, true))
      .toEqual({ tone: "--bf-danger", strength: STOREY_TINT.finding, pulse: true });
    expect(storeyTint({ editing: true, editedBy: "--stage-agent-1" }, true))
      .toEqual({ tone: "--stage-agent-1", strength: STOREY_TINT.editing, pulse: true });
    expect(storeyTint({ editedBy: "--stage-agent-1" }, true))
      .toEqual({ tone: "--stage-accent", strength: STOREY_TINT.blueprint, pulse: false });
    expect(storeyTint({ editedBy: "--stage-agent-1" }))
      .toEqual({ tone: "--stage-agent-1", strength: STOREY_TINT.edited, pulse: false });
  });

  it("leaves an untouched storey untinted, and an edit with no known editor unpulsed", () => {
    expect(storeyTint({})).toBeUndefined();
    expect(storeyTint({ editing: true })).toBeUndefined();
  });
});

describe("building caption", () => {
  it("shows the name alone until there are changes, then +add −del", () => {
    expect(buildingCaption("orders")).toEqual({ label: "orders", add: 0, del: 0, text: "orders" });
    expect(buildingCaption("orders", { add: 12, del: 3 }).text).toBe("orders +12 −3");
    expect(buildingCaption("orders", { add: -4, del: 0 }).text).toBe("orders");
  });
});

describe("regression: code-city buildings match the mockup", () => {
  it("centres each storey body in its storey so the seams above and below meet it with no slit", () => {
    const [building] = layoutWorldGeometry(one()).buildings;
    building!.storeys.forEach((storey, floor) => {
      const bodyBottom = storey.body.center[1] - storey.body.size[1] / 2;
      const bodyTop = storey.body.center[1] + storey.body.size[1] / 2;
      const seamBelow = WORLD_GEOMETRY.districtHeight + floor * WORLD_GEOMETRY.storey + WORLD_GEOMETRY.storeySeam / 2;
      const seamAbove = storey.seam.center[1] - storey.seam.size[1] / 2;
      expect(bodyBottom).toBeCloseTo(floor ? seamBelow : WORLD_GEOMETRY.districtHeight + 0.04, 12);
      expect(bodyTop).toBeCloseTo(seamAbove, 12);
    });
  });

  it("outlines every storey in the border token", () => {
    const placed = layoutWorldGeometry(MOCKUP_WORLD);
    expect(new Set(placed.buildings.flatMap((b) => b.storeys.map((s) => s.outline)))).toEqual(new Set(["--stage-border"]));
  });

  it("roofs each district's buildings in that district's site colour, not the accent", () => {
    const placed = layoutWorldGeometry(MOCKUP_WORLD);
    placed.districts.forEach((district, index) => {
      for (const id of district.buildingIds) {
        expect(placed.buildings.find((b) => b.id === id)!.cap.tone).toBe(worldSiteToken(index));
      }
    });
  });

  it("carries the last editor into the roof, the storey tint and the room slot, and the change counts into the caption", () => {
    const [building] = layoutWorldGeometry(one({ editedBy: "--stage-agent-2", changes: { add: 5, del: 1 } })).buildings;
    expect(building!.cap.tone).toBe("--stage-agent-2");
    expect(building!.caption.text).toBe("b +5 −1");
    expect(building!.storeys[0]!.rooms[0]!.editedBy).toBe("--stage-agent-2");
    expect(building!.storeys[1]!.rooms[0]!.editedBy).toBeUndefined();
    expect(building!.storeys[0]!.tint).toBeUndefined();
  });

  it("tints every storey of a blueprint building", () => {
    const [building] = layoutWorldGeometry(one({ blueprint: true })).buildings;
    expect(building!.storeys.map((s) => s.tint?.strength)).toEqual([STOREY_TINT.blueprint, STOREY_TINT.blueprint]);
  });

  it("lays out the same model to the same placement every time", () => {
    expect(layoutWorldGeometry(MOCKUP_WORLD, 0.5)).toEqual(layoutWorldGeometry(MOCKUP_WORLD, 0.5));
  });
});
