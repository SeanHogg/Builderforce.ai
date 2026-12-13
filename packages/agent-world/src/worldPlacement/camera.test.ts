import { describe, expect, it } from "vitest";
import {
  fitWorldCamera,
  worldBasePhi,
  worldCameraAtDistance,
  worldFitDistance,
  worldFlatness,
} from "./camera.js";
import { WORLD_CAMERA_MODE } from "./constants.js";

describe("World camera", () => {
  it("exports the World mode and the mockup's fitted perspective pose", () => {
    const camera = fitWorldCamera({ width: 1600, height: 900 });
    expect(WORLD_CAMERA_MODE).toBe("world");
    expect(camera.mode).toBe("world");
    expect(camera.projection).toBe("perspective");
    expect(camera.fov).toBe(40);
    expect(camera.distance).toBe(58);
    expect(camera.theta).toBe(0.6);
    expect(camera.phi).toBe(0.525);
    expect(camera.target).toEqual([0, 0, -1]);
    expect(camera.position[0]).toBeCloseTo(16.4143567380927, 10);
    expect(camera.position[1]).toBeCloseTo(50.188788614130594, 10);
    expect(camera.position[2]).toBeCloseTo(22.992798717964238, 10);
  });

  it("moves continuously from 3D to a flat map", () => {
    expect(worldBasePhi(22)).toBe(1.02);
    expect(worldBasePhi(58)).toBe(0.525);
    expect(worldBasePhi(120)).toBeCloseTo(0.03, 12);
    const near = worldCameraAtDistance(22);
    const far = worldCameraAtDistance(120);
    expect(near.flatness).toBe(0);
    expect(near.heightFactor).toBe(1);
    expect(far.phi).toBeCloseTo(0.03, 12);
    expect(far.flatness).toBe(1);
    expect(far.heightFactor).toBeCloseTo(0.07, 12);
    expect(worldFlatness(0.525)).toBeCloseTo(0.033638, 12);
    expect(worldCameraAtDistance(58).heightFactor).toBeCloseTo(0.96871666, 8);
  });

  it("fits a radius against the narrower horizontal and vertical field at all four widths", () => {
    const expected = new Map([
      [1600, 26.31423960146779],
      [1220, 26.31423960146779],
      [760, 28.09931131162458],
      [360, 59.3761455190795],
    ]);
    for (const width of expected.keys()) {
      expect(worldFitDistance(10, 40, { width, height: 900 })).toBeCloseTo(expected.get(width)!, 5);
    }
  });

  it("clamps interior tilt separately and leaves its floors fully raised", () => {
    const interior = worldCameraAtDistance(17, { interior: true, tilt: -2, target: [2, 3, 4] });
    expect(interior.phi).toBe(0.25);
    expect(interior.flatness).toBe(0);
    expect(interior.heightFactor).toBe(1);
    expect(interior.target).toEqual([2, 3, 4]);
    expect(worldCameraAtDistance(1).distance).toBe(7);
    expect(worldCameraAtDistance(500).distance).toBe(120);
  });
});
