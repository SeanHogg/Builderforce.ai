import { describe, expect, it } from "vitest";
import { explodeWorldBuilding, worldElevator } from "./interior.js";
import { MOCKUP_WORLD } from "./mockup.fixture.js";
import { WORLD_COLOR_TOKENS } from "./theme.js";
import { worldPlacement } from "./worldPlacement.js";
import type { WorldThemeName } from "./types.js";

const widths = [1600, 1220, 760, 360] as const;
const themes: readonly WorldThemeName[] = ["dark", "light"];
const expectedViewports = {
  1600: { stageWidth: 1572, stageHeight: 788, compact: false, controlSize: 32, elevatorLeft: 1292, elevatorVisible: true },
  1220: { stageWidth: 1192, stageHeight: 788, compact: false, controlSize: 32, elevatorLeft: 912, elevatorVisible: true },
  760: { stageWidth: 732, stageHeight: 788, compact: true, controlSize: 44, elevatorLeft: 452, elevatorVisible: false },
  360: { stageWidth: 332, stageHeight: 788, compact: true, controlSize: 44, elevatorLeft: 52, elevatorVisible: false },
} as const;

const building = (id: string) => worldPlacement(MOCKUP_WORLD).buildings.find((entry) => entry.id === id)!;

describe("world placement mockup regression", () => {
  for (const width of widths) for (const theme of themes) {
    it(`keeps the mockup geometry at ${width}px in ${theme}`, () => {
      const placed = worldPlacement(MOCKUP_WORLD, { viewport: { width, height: 900 }, theme });
      const reference = worldPlacement(MOCKUP_WORLD);
      const expected = expectedViewports[width];
      const { elevatorLeft, elevatorVisible, ...viewport } = expected;
      expect(placed.viewport).toEqual({ width, height: 900, ...viewport });
      expect(placed.districts).toEqual(reference.districts);
      expect(placed.buildings).toEqual(reference.buildings);
      expect(placed.rooms).toEqual(reference.rooms);
      expect(placed.bounds).toEqual(reference.bounds);
      expect(placed.fitCamera.distance).toBe(58);
      expect(placed.fitCamera.target).toEqual([0, 0, -1]);
      expect(placed.palette.colors).toEqual(WORLD_COLOR_TOKENS);
      expect(placed.palette.hemisphereIntensity).toBe(theme === "dark" ? 1.45 : 1.3);
      expect(placed.palette.sunIntensity).toBe(theme === "dark" ? 1.7 : 1.9);

      const elevator = worldElevator(building("orders"), { viewport: { width, height: 900 } });
      expect(elevator.left).toBe(elevatorLeft);
      expect(elevator.visible).toBe(elevatorVisible);
      expect(elevator.top).toBe(12);
      expect(elevator.width).toBe(210);
      expect(elevator.floors.map((floor) => floor.floor)).toEqual([3, 2, 1, 0]);
      expect(explodeWorldBuilding(building("orders"))).toEqual(explodeWorldBuilding(reference.buildings[0]!));
    });
  }

  it("lays out two-column districts, roads, labels and bounds exactly as the mockup", () => {
    const placed = worldPlacement(MOCKUP_WORLD);
    expect(placed.districts.map((district) => district.plate.size)).toEqual([
      [16.4, 0.24, 16.4], [16.4, 0.24, 16.4], [16.4, 0.24, 9.4], [16.4, 0.24, 9.4],
    ]);
    expect(placed.districts[0]!.labelAt.slice(0, 2)).toEqual([-25, 0.3]);
    expect(placed.districts[0]!.labelAt[2]).toBeCloseTo(0.9, 12);
    expect(placed.districts[2]!.labelAt.slice(0, 2)).toEqual([25, 0.3]);
    expect(placed.districts[2]!.labelAt[2]).toBeCloseTo(9.6, 12);
    expect(placed.districts[0]!.road.center).toEqual([-12.5, 0.03, -4]);
    expect(placed.districts[0]!.road.length).toBeCloseTo(Math.hypot(25, 8), 12);
    expect(placed.districts[0]!.road.yaw).toBeCloseTo(Math.atan2(-25, -8), 12);
    expect(placed.bounds.min).toEqual([-33.2, 0, -16.2]);
    expect(placed.bounds.max[0]).toBe(33.2);
    expect(placed.bounds.max[1]).toBeCloseTo(5.89, 12);
    expect(placed.bounds.max[2]).toBe(19.7);
    expect(placed.buildings).toHaveLength(9);
    expect(placed.rooms.size).toBe(33);
  });

  it("places skyscraper storeys, caps, doors and room marks at the mockup coordinates", () => {
    const orders = building("orders");
    expect(orders.position).toEqual([-28.5, 0.24, -11.5]);
    expect(orders.top).toBe(5.2);
    expect(orders.storeys[1]!.body).toEqual({
      center: [-28.5, 2.19, -11.5], size: [3.6, 1.22, 3.6], tone: "--stage-envelope",
    });
    expect(orders.storeys[1]!.seam).toEqual({
      center: [-28.5, 2.84, -11.5], size: [3.66, 0.08, 3.66], tone: "--stage-grid",
    });
    expect(orders.cap.center[0]).toBe(-28.5);
    expect(orders.cap.center[1]).toBeCloseTo(5.52, 12);
    expect(orders.cap.center[2]).toBe(-11.5);
    expect(orders.cap.size).toEqual([3.7, 0.16, 3.7]);
    expect(orders.labelAt[0]).toBe(-28.5);
    expect(orders.labelAt[1]).toBeCloseTo(5.89, 12);
    expect(orders.labelAt[2]).toBe(-11.5);
    const length = Math.hypot(28.5, 11.5);
    expect(orders.direction[0]).toBeCloseTo(28.5 / length, 12);
    expect(orders.door[0]).toBeCloseTo(-28.5 + (28.5 / length) * 2.9, 12);
    expect(orders.door[2]).toBeCloseTo(-11.5 + (11.5 / length) * 2.9, 12);
    const room = orders.storeys[1]!.rooms[0]!;
    expect(room).toMatchObject({ id: "api/src/orders/service.ts", floor: 1, scale: 0.5 });
    expect(room.position[0]).toBe(-28.5);
    expect(room.position[1]).toBeCloseTo(2.19, 12);
    expect(room.position[2]).toBe(-11.5);
  });

  it("collapses storeys and their room anchors to seven percent at the flat end", () => {
    const flat = worldPlacement(MOCKUP_WORLD, { distance: 120 });
    expect(flat.camera.phi).toBeCloseTo(0.03, 12);
    expect(flat.camera.flatness).toBe(1);
    expect(flat.camera.heightFactor).toBeCloseTo(0.07, 12);
    expect(flat.buildings[0]!.storeys[0]!.body.size[1]).toBeCloseTo(1.22 * 0.07, 12);
    expect(flat.buildings[0]!.top).toBeCloseTo(5.2 * 0.07, 12);
    expect(flat.buildings[0]!.storeys[1]!.rooms[0]!.position[1]).toBeCloseTo(0.24 + 1.5 * 1.3 * 0.07, 12);
  });

  it("uses only design-system colour tokens", () => {
    for (const token of Object.values(WORLD_COLOR_TOKENS)) expect(token).toMatch(/^--(?:bf|stage)-/);
  });
});
