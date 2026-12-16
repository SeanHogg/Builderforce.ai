import { describe, expect, it } from "vitest";
import { WORLD_GEOMETRY } from "./constants.js";
import {
  WORLD_INTERIOR_DIM,
  WORLD_INTERIOR_STACK_MS,
  explodeWorldBuilding,
  floorChanges,
  floorOccupants,
  interiorFloorOpacity,
  interiorSpread,
  worldElevator,
} from "./interior.js";
import { layoutWorldGeometry } from "./layout.js";
import { MOCKUP_WORLD } from "./mockup.fixture.js";
import { worldPlacement } from "./worldPlacement.js";

const orders = worldPlacement(MOCKUP_WORLD).buildings.find((building) => building.id === "orders")!;

describe("interior stack-apart clock", () => {
  it("eases from closed to fully apart over the stack time", () => {
    expect(interiorSpread(0)).toBe(0);
    expect(interiorSpread(WORLD_INTERIOR_STACK_MS / 2)).toBeCloseTo(0.875, 12);
    expect(interiorSpread(WORLD_INTERIOR_STACK_MS)).toBe(1);
    expect(interiorSpread(WORLD_INTERIOR_STACK_MS * 3)).toBe(1);
    expect(interiorSpread(-50)).toBe(0);
  });

  it("lands at once under reduced motion or with no clock", () => {
    expect(interiorSpread(0, true)).toBe(1);
    expect(interiorSpread(Number.NaN)).toBe(1);
    expect(interiorSpread(Infinity)).toBe(1);
  });
});

describe("interior floors", () => {
  it("dims every floor but the selected one, and none when none is selected", () => {
    expect(interiorFloorOpacity(2, null)).toBe(1);
    expect(interiorFloorOpacity(2, undefined)).toBe(1);
    expect(interiorFloorOpacity(2, 2)).toBe(1);
    expect(interiorFloorOpacity(1, 2)).toBe(WORLD_INTERIOR_DIM);
  });

  it("regression: a selected floor dims the others instead of dropping them to wireframe", () => {
    const interior = explodeWorldBuilding(orders, { selectedFloor: 1 });
    expect(interior.floors.map((floor) => floor.opacity)).toEqual([0.12, 1, 0.12, 0.12]);
    expect(interior.rooms.filter((room) => room.floor !== 1).every((room) => room.opacity === 0.12)).toBe(true);
    expect(explodeWorldBuilding(orders).floors.every((floor) => floor.opacity === 1)).toBe(true);
  });

  it("regression: the floors stack apart from the building's own storeys", () => {
    const closed = explodeWorldBuilding(orders, { spread: 0 });
    closed.floors.forEach((floor, index) => {
      expect(floor.y).toBeCloseTo(WORLD_GEOMETRY.districtHeight + index * WORLD_GEOMETRY.storey, 12);
    });
    const half = explodeWorldBuilding(orders, { spread: 0.5 });
    const open = explodeWorldBuilding(orders, { spread: 1 });
    half.floors.forEach((floor, index) => {
      expect(floor.y).toBeCloseTo((closed.floors[index]!.y + open.floors[index]!.y) / 2, 12);
    });
    expect(explodeWorldBuilding(orders, { spread: 7 })).toEqual(open);
    expect(explodeWorldBuilding(orders)).toEqual(open);
  });

  it("regression: a room's cap takes its last editor's colour, else the building's roof", () => {
    const model = {
      districts: [{ id: "d", label: "d/", x: 25, z: -8, buildings: [{ id: "b", label: "b", site: 4, layers: [
        { id: "l", label: "L", rooms: [{ id: "a.ts", label: "a.ts", editedBy: "--stage-agent-3" as const }, { id: "c.ts", label: "c.ts" }] },
      ] }] }],
    };
    const [building] = layoutWorldGeometry(model).buildings;
    const rooms = explodeWorldBuilding(building!).rooms;
    expect(rooms.map((room) => room.cap.tone)).toEqual(["--stage-agent-3", "--stage-site-5"]);
  });
});

describe("elevator rows", () => {
  it("sums a floor's added and removed lines over its files", () => {
    const changes = new Map([["a", { add: 3, del: 2 }], ["b", { add: 1, del: 0 }], ["x", { add: 9, del: 9 }]]);
    expect(floorChanges(["a", "b", "c"], changes)).toBe(6);
    expect(floorChanges(["a"], undefined)).toBe(0);
    expect(floorChanges(["n"], new Map([["n", { add: -2, del: 1 }]]))).toBe(1);
  });

  it("regression: lists each agent on a floor once, in file order", () => {
    const impl = { id: "impl", label: "Implement" }, tester = { id: "tester", label: "Tester" };
    const occupants = new Map([["a", [impl]], ["b", [tester, impl]]]);
    expect(floorOccupants(["a", "b"], occupants)).toEqual([impl, tester]);
    expect(floorOccupants(["z"], occupants)).toEqual([]);
  });

  it("gives every elevator floor its files and its change count", () => {
    const changes = new Map([["api/src/orders/service.ts", { add: 12, del: 3 }], ["api/src/orders/discount.ts", { add: 1, del: 1 }]]);
    const elevator = worldElevator(orders, { viewport: { width: 1600, height: 900 }, changes });
    const service = elevator.floors.find((floor) => floor.layerId === "service")!;
    expect(service.files).toEqual(["api/src/orders/service.ts", "api/src/orders/discount.ts"]);
    expect(service.changes).toBe(17);
    expect(elevator.floors.find((floor) => floor.layerId === "routes")!.changes).toBe(0);
  });
});

describe("interiorSpread's clock", () => {
  it("regression: a negative clock (a host clock just behind the open stamp) lands open at once, as its contract says", () => {
    expect(interiorSpread(-5)).toBe(1);
  });
});
