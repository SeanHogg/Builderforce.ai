import { describe, expect, it } from "vitest";
import {
  ARRIVE_EPSILON, IDLE_PHASE_RATE, SIT_DROP, SIT_LEGS, WALK_PHASE_RATE, WALK_SPEED, easeAngle, headingOf, limbsFor,
  poseAnimates, poseFor, ringLook, spawnWalker, stepFade, stepWalker, type Walker,
} from "./motion.js";

const at = (x: number, z: number, extra: Partial<Walker> = {}): Walker => ({ x, y: 0, z, yaw: 0, phase: 0, moving: false, ...extra });

describe("stepWalker", () => {
  it("moves toward the target at the walk speed and turns to face the way it goes", () => {
    const next = stepWalker(at(0, 0), { x: 10, y: 0, z: 0 }, 0.1, { speed: WALK_SPEED });
    expect(next.x).toBeCloseTo(WALK_SPEED * 0.1);
    expect(next.z).toBeCloseTo(0);
    expect(next.moving).toBe(true);
    expect(next.phase).toBeCloseTo(0.1 * WALK_PHASE_RATE);
    // The front is −Z: walking +X turns toward −π/2.
    expect(Math.sign(next.yaw)).toBe(Math.sign(headingOf(1, 0)));
  });

  it("never overshoots, and stops on arrival facing the target's yaw", () => {
    let walker = at(0, 0);
    for (let i = 0; i < 200; i++) walker = stepWalker(walker, { x: 1, y: 0, z: 0, yaw: 1 }, 0.05, { speed: WALK_SPEED });
    expect(walker.x).toBeCloseTo(1);
    expect(walker.moving).toBe(false);
    expect(walker.yaw).toBeCloseTo(1);
  });

  it("idles in place within the arrival radius, breathing at the idle rate", () => {
    const next = stepWalker(at(0, 0), { x: ARRIVE_EPSILON / 2, y: 0, z: 0 }, 0.1, { speed: WALK_SPEED });
    expect(next.moving).toBe(false);
    expect(next.x).toBe(0);
    expect(next.phase).toBeCloseTo(0.1 * IDLE_PHASE_RATE);
  });

  it("snaps to the target under reduced motion", () => {
    const next = stepWalker(at(0, 0), { x: 10, y: 2, z: -3, yaw: 0.5 }, 0.016, { speed: WALK_SPEED, reducedMotion: true });
    expect(next).toMatchObject({ x: 10, y: 2, z: -3, yaw: 0.5, moving: false });
  });

  it("regression: a figure tweens toward a new place instead of snapping to it", () => {
    const start = at(0, 0), target = { x: 20, y: 0, z: 0 };
    const frames: number[] = [];
    let walker = start;
    for (let i = 0; i < 5; i++) { walker = stepWalker(walker, target, 1 / 60, { speed: WALK_SPEED }); frames.push(walker.x); }
    expect(frames[0]).toBeGreaterThan(0);
    expect(frames[0]).toBeLessThan(target.x);
    for (let i = 1; i < frames.length; i++) expect(frames[i]!).toBeGreaterThan(frames[i - 1]!);
    expect(walker.x).toBeLessThan(1);
  });

  it("regression: a walker whose last stride ends inside the arrival radius lands on the target, not short of it", () => {
    // 0.05 s at WALK_SPEED is 0.32 a stride: 0 → 0.32 → 0.64 → 0.96, which is inside ARRIVE_EPSILON of 1.
    let walker = at(0, 0);
    for (let i = 0; i < 3; i++) walker = stepWalker(walker, { x: 1, y: 0, z: 0 }, 0.05, { speed: WALK_SPEED });
    expect(walker.moving).toBe(true);
    expect(1 - walker.x).toBeLessThan(ARRIVE_EPSILON);
    walker = stepWalker(walker, { x: 1, y: 0, z: 0 }, 0.05, { speed: WALK_SPEED });
    expect(walker.x).toBe(1);
    expect(walker.moving).toBe(false);
  });
});

describe("spawnWalker and easeAngle", () => {
  it("spawns on the target, or at a given point (a sub-agent at its parent)", () => {
    expect(spawnWalker({ x: 3, y: 0, z: 4, yaw: 1 })).toMatchObject({ x: 3, z: 4, yaw: 1, moving: false });
    expect(spawnWalker({ x: 3, y: 0, z: 4 }, { x: -1, y: 0, z: 2 })).toMatchObject({ x: -1, z: 2 });
  });

  it("eases the short way round", () => {
    expect(easeAngle(Math.PI - 0.1, -Math.PI + 0.1, 1)).toBeCloseTo(Math.PI + 0.1);
    expect(easeAngle(0, 1, 0.5)).toBeCloseTo(0.5);
    expect(easeAngle(0, 1, 5)).toBeCloseTo(1);
  });
});

describe("pose for each live state", () => {
  it("walking outranks the state; a seat makes it sit; otherwise the live state is the pose", () => {
    expect(poseFor("editing", { moving: true }, {})).toBe("walking");
    expect(poseFor("editing", { moving: false }, { seated: true })).toBe("sitting");
    for (const live of ["idle", "reading", "editing", "running", "thinking", "waiting", "failed"] as const) {
      expect(poseFor(live, { moving: false }, {})).toBe(live);
    }
  });

  it("maps each pose to its joints", () => {
    const walk = limbsFor("walking", Math.PI / 2, 0);
    expect(walk.legL).toBeCloseTo(0.7);
    expect(walk.legR).toBeCloseTo(-0.7);
    expect(walk.armL).toBeCloseTo(-0.7);
    expect(limbsFor("sitting", 0, 0)).toMatchObject({ legL: SIT_LEGS, legR: SIT_LEGS, drop: SIT_DROP });
    expect(limbsFor("editing", 0, 0).armL).toBeCloseTo(-1.1);
    expect(limbsFor("reading", 0, 0).headX).toBeCloseTo(0.2);
    expect(limbsFor("running", 0, 0).armR).toBeCloseTo(-1.3);
    expect(limbsFor("thinking", 0, 1).headY).not.toBe(0);
    expect(limbsFor("idle", 3, 3)).toMatchObject({ headX: 0, headY: 0, armL: 0, armR: 0, legL: 0, legR: 0, drop: 0 });
  });

  it("keeps each pose but stops its motion under reduced motion", () => {
    expect(limbsFor("walking", Math.PI / 2, 0, true).legL).toBe(0);
    expect(limbsFor("editing", 0, 0.3, true).armL).toBe(-1.1);
    expect(limbsFor("thinking", 0, 1, true).headY).toBe(0);
    expect(poseAnimates("editing", true)).toBe(false);
    expect(poseAnimates("editing")).toBe(true);
    expect(poseAnimates("idle")).toBe(false);
  });
});

describe("ring and fade", () => {
  it("enlarges a selected or waiting ring, and only a waiting one pulses", () => {
    expect(ringLook("idle", false, 0)).toEqual({ scale: 1, strength: 0.5 });
    expect(ringLook("idle", true, 0).scale).toBe(1.3);
    const a = ringLook("waiting", false, 0.1), b = ringLook("waiting", false, 0.3);
    expect(a.scale).not.toBe(b.scale);
    expect(ringLook("waiting", false, 0.1, true)).toEqual(ringLook("waiting", false, 0.3, true));
  });

  it("eases an opacity, or lands it at once under reduced motion", () => {
    expect(stepFade(0, 1, 0.1)).toBeCloseTo(0.4);
    expect(stepFade(0, 1, 0.1, true)).toBe(1);
  });
});
