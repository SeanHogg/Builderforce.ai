import { describe, expect, it } from "vitest";
import { interiorCameraTarget } from "./camera.js";
import { explodeWorldBuilding, interiorRoom, worldElevator } from "./interior.js";
import { MOCKUP_WORLD } from "./mockup.fixture.js";
import { worldPlacement } from "./worldPlacement.js";

const placed = worldPlacement(MOCKUP_WORLD);
const orders = placed.buildings.find((building) => building.id === "orders")!;

describe("exploded world interior", () => {
  it("stacks storeys apart and places a room, door and agent anchor per file", () => {
    const interior = explodeWorldBuilding(orders);
    const expectedFloors = [[0.3, 10, 8], [3.9, 11, 8], [7.5, 15, 8], [11.1, 11, 8]] as const;
    interior.floors.forEach((floor, index) => {
      expect(floor.y).toBeCloseTo(expectedFloors[index]![0], 12);
      expect([floor.width, floor.depth]).toEqual([expectedFloors[index]![1], expectedFloors[index]![2]]);
    });
    expect(interior.floors[1]!.plate).toEqual({
      center: [-28.5, 3.9, -11.5], size: [11, 0.25, 8], tone: "--stage-envelope",
    });
    expect(interior.floors[1]!.glass).toEqual({
      center: [-28.5, 5.5, -11.5], size: [11, 3.2, 8], tone: "--stage-border",
    });
    expect(interior.floors[1]!.labelAt).toEqual([-32.8, 4.3, -7.5]);
    const service = interiorRoom(interior, "api/src/orders/service.ts")!;
    expect(service.room).toEqual({
      center: [-30.5, 4.58, -12.7], size: [3, 1.1, 2.6], tone: "--stage-room-floor",
    });
    expect(service.door.size).toEqual([0.9, 0.85, 0.05]);
    expect(service.door.tone).toBe("--stage-wall");
    expect(service.door.center[0]).toBe(-30.5);
    expect(service.door.center[1]).toBe(4.45);
    expect(service.door.center[2]).toBeCloseTo(-11.39, 12);
    expect(service.cap.center).toEqual([-30.5, 5.17, -12.7]);
    expect(service.labelAt).toEqual([-30.5, 5.45, -12.7]);
    expect(service.agentAnchor).toEqual([-30.5, 4.03, -11]);
    expect(interior.rooms).toHaveLength(8);
    expect(interior.cameraTarget).toEqual([-28.5, 7.2, -11.5]);
    expect(interior.cameraDistance).toBeCloseTo(30.64, 12);
  });

  it("uses the selected floor camera target and the building exit camera distance", () => {
    expect(interiorCameraTarget(-28.5, -11.5, 4, 2)).toEqual({ target: [-28.5, 8.5, -11.5], distance: 17 });
    expect(interiorCameraTarget(-28.5, -11.5, 4)).toEqual({ target: [-28.5, 7.2, -11.5], distance: 30.64 });
  });

  it("lists who is on each floor, highest first, and keeps the world exit action", () => {
    const occupants = new Map([
      ["api/src/orders/service.ts", [{ id: "impl", label: "Implement", tone: "--bf-accent" } as const]],
      ["api/src/orders/service.test.ts", [
        { id: "tester", label: "Tester", tone: "--bf-success" } as const,
        { id: "review", label: "Review", tone: "--bf-warning" } as const,
      ]],
    ]);
    const elevator = worldElevator(orders, { viewport: { width: 1220, height: 900 }, selectedFloor: 1, occupants });
    expect(elevator.floors[0]).toMatchObject({ floor: 3, number: 4, selected: false });
    expect(elevator.floors[1]).toMatchObject({ floor: 2, number: 3, selected: false });
    expect(elevator.floors[2]).toMatchObject({ floor: 1, number: 2, selected: true });
    expect(elevator.floors[2]!.occupants).toEqual([{ id: "impl", label: "Implement", tone: "--bf-accent" }]);
    expect(elevator.floors[0]!.occupants.map((occupant) => occupant.id)).toEqual(["tester", "review"]);
    expect(elevator.exitAction).toBe("world");
  });
});
