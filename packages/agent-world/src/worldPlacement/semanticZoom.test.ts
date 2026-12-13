import { describe, expect, it } from "vitest";
import {
  WORLD_ZOOM_BANDS,
  WORLD_ZOOM_LEVELS,
  stepWorldZoom,
  worldZoomFor,
  worldZoomIndex,
  worldZoomLevel,
} from "./semanticZoom.js";

describe("world semantic zoom", () => {
  it("adds layer between building and room without dropping the outer levels", () => {
    expect(WORLD_ZOOM_LEVELS).toEqual(["world", "district", "building", "layer", "room"]);
    expect(WORLD_ZOOM_BANDS).toEqual([
      { level: "world", enterPx: 0, exitPx: 0 },
      { level: "district", enterPx: 120, exitPx: 96 },
      { level: "building", enterPx: 240, exitPx: 190 },
      { level: "layer", enterPx: 330, exitPx: 260 },
      { level: "room", enterPx: 420, exitPx: 330 },
    ]);
    expect(worldZoomIndex("layer")).toBe(3);
    expect(worldZoomLevel(3)).toBe("layer");
    expect(worldZoomLevel(-1)).toBe("world");
    expect(worldZoomLevel(99)).toBe("room");
  });

  it("enters one level at a time at the exact thresholds", () => {
    expect(stepWorldZoom("world", 119.999, 0)).toBe("world");
    expect(stepWorldZoom("world", 120, 0)).toBe("district");
    expect(stepWorldZoom("district", 240, 0)).toBe("building");
    expect(stepWorldZoom("building", 330, 0)).toBe("layer");
    expect(stepWorldZoom("layer", 420, 0)).toBe("room");
    expect(stepWorldZoom("room", 999, 999)).toBe("room");
  });

  it("uses exit hysteresis and entering wins over leaving", () => {
    expect(stepWorldZoom("layer", 0, 260)).toBe("layer");
    expect(stepWorldZoom("layer", 0, 259.999)).toBe("building");
    expect(stepWorldZoom("layer", 420, 0)).toBe("room");
    expect(stepWorldZoom("district", 0, 96)).toBe("district");
    expect(stepWorldZoom("district", 0, 95)).toBe("world");
    expect(stepWorldZoom("world", 0, 0)).toBe("world");
  });

  it("computes a zoom threshold with the same half-size and overshoot convention as the stage", () => {
    expect(worldZoomFor("district", 2)).toBeCloseTo((120 * 1.15) / 4, 12);
    expect(worldZoomFor("layer", 0.5)).toBe(330 * 1.15);
    expect(worldZoomFor("room", 0)).toBe((420 * 1.15) / 1e-6);
    expect(worldZoomFor("world", 1)).toBe(0);
  });
});
