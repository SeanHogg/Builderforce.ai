import { describe, expect, it } from "vitest";
import {
  fitWorldCamera,
  WORLD_CAMERA_MOTION,
  worldBasePhi,
  worldCameraAtDistance,
  worldCameraModel,
  worldFitDistance,
  worldFlatness,
  worldFrameBeside,
  worldPitchAt,
  worldTrackDistance,
  worldZoomKnob,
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

const DEG = 180 / Math.PI;

describe("the stage rig's world camera model (WP-I)", () => {
  it("rests at the mockup's pitch for a distance: 3D near, a flat map far, a fixed pitch inside", () => {
    expect(worldPitchAt(22)).toBeCloseTo(90 - 1.02 * DEG, 12);
    expect(worldPitchAt(58)).toBeCloseTo(90 - 0.525 * DEG, 12);
    expect(worldPitchAt(120)).toBeCloseTo(90 - 0.03 * DEG, 9);
    expect(worldPitchAt(120, true)).toBeCloseTo(90 - 0.85 * DEG, 12);
  });

  it("scales the mockup's limits and Flat / 3D distances by the stage unit, reading the pitch in world units", () => {
    const model = worldCameraModel(10);
    expect(model.distance).toEqual([70, 1200]);
    expect(model.flat).toBe(1200);
    expect(model.solid).toBe(360);
    expect(model.pitchAt(580)).toBeCloseTo(worldPitchAt(58), 12);
    expect(model.pitch[0]).toBeCloseTo(90 - 1.35 * DEG, 12);
    expect(model.pitch[1]).toBeCloseTo(90 - 0.02 * DEG, 12);
    expect(model.lean[1]).toBeCloseTo(DEG, 12);
    expect(model.turnDegPerPx).toBeCloseTo(0.006 * DEG, 12);
    expect(model.leanDegPerPx).toBeCloseTo(0.004 * DEG, 12);
    expect(model.wheelRate).toBe(WORLD_CAMERA_MOTION.wheelRate);
  });

  it("sinks the extrude as the view goes flat, the mockup's height factor; inside, heights stay full", () => {
    const model = worldCameraModel();
    expect(model.extrudeAt(worldPitchAt(22))).toBe(1);
    expect(model.extrudeAt(worldPitchAt(120))).toBeCloseTo(0.07, 12);
    expect(worldCameraModel(1, true).extrudeAt(89)).toBe(1);
    expect(worldCameraModel(1, true).pitch[1]).toBeCloseTo(90 - 0.25 * DEG, 12);
  });

  it("the zoom slider: flat map at the top, 3D at the bottom, and the knob lands where the track was clicked", () => {
    expect(worldTrackDistance(0)).toBe(120);
    expect(worldTrackDistance(1)).toBe(22);
    expect(worldZoomKnob(120)).toBe(0);
    expect(worldZoomKnob(22)).toBe(1);
    expect(worldZoomKnob(7)).toBe(1);
    for (const f of [0, 0.25, 0.5, 0.9, 1]) expect(worldZoomKnob(worldTrackDistance(f))).toBeCloseTo(f, 12);
    expect(worldTrackDistance(-1)).toBe(120);
  });

  it("frames a place beside an open panel: shifted along the heading by the panel's share, none with no panel", () => {
    expect(worldFrameBeside(4, 5, 30, 0.6, 0, 16 / 9)).toEqual({ target: [4, 0, 5], distance: 30 });
    const shift = 0.5 * 30 * Math.tan((20 * Math.PI) / 180) * 2;
    const { target } = worldFrameBeside(0, 0, 30, 0, 0.5, 2);
    expect(target[0]).toBeCloseTo(-shift, 12);
    expect(target[2]).toBeCloseTo(0, 12);
    expect(worldFrameBeside(0, 0, 30, 0, 5, 2).target[0]).toBeCloseTo(-shift * 1.6, 12); // the share caps at 0.8
  });

  it("regression: the camera's own pose keeps the same polar-angle limits the rig model states", () => {
    expect(worldCameraAtDistance(120, { tilt: -2 }).phi).toBe(WORLD_CAMERA_MOTION.phi[0]);
    expect(worldCameraAtDistance(22, { tilt: 2 }).phi).toBe(WORLD_CAMERA_MOTION.phi[1]);
    expect(worldCameraAtDistance(17, { interior: true, tilt: -2 }).phi).toBe(WORLD_CAMERA_MOTION.interiorPhi[0]);
  });
});
