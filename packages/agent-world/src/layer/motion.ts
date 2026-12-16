/**
 * Agent motion (the mockup's per-frame figure step, M:3661-3688): agents WALK between the places the crowd gives them
 * instead of snapping, turn to face where they go, sit at seats, and each live state has a pose. Pure: a host keeps one
 * `Walker` per agent, steps it every frame with `stepWalker`, and turns `limbsFor(poseFor(...))` into joint angles.
 * Distances are in the mockup's units (a figure ≈ 2.3 tall); a host multiplies speeds by its world unit.
 */
import type { AgentLiveState } from "../activityModel.js";

/** Walk speed, units/s (M:3665), and a sub-agent's (it hurries after its parent). */
export const WALK_SPEED = 6.4;
export const SUB_AGENT_SPEED = 7.5;
/** The yaw eases toward its goal at this rate, ×/s (M:3669). */
export const YAW_EASE = 10;
/** The height eases at this rate, ×/s (M:3663). */
export const RISE_EASE = 8;
/** Arrived: closer than this to the target (M:3664). */
export const ARRIVE_EPSILON = 0.08;
/** Walk-cycle phase rate while walking, and the idle breathing rate (M:3673). */
export const WALK_PHASE_RATE = 11;
export const IDLE_PHASE_RATE = 3;
/** Leg and arm swing amplitude, radians. */
export const SWING = 0.7;
/** A seated figure's legs (radians) and how far its body lowers (body units). */
export const SIT_LEGS = 1.45;
export const SIT_DROP = 0.42;
/** Figure size: a sub-agent is smaller than a top-level agent (M:1734). */
export const FIGURE_SCALE = 1.15;
export const SUB_FIGURE_SCALE = 0.85;
/** Opacity eases toward its goal at this rate, ×/s (M:3684). */
export const FADE_RATE = 4;

export interface Point3 { x: number; y: number; z: number }

/** One agent's figure as it moves: where it is, the way it faces, its walk phase, and whether it is walking. */
export interface Walker extends Point3 {
  yaw: number;
  phase: number;
  moving: boolean;
}

/** Where the crowd wants an agent: the point, the way to face once there, and whether it is a seat. */
export interface WalkTarget extends Point3 {
  yaw?: number;
  seated?: boolean;
}

export interface StepOptions {
  /** Units/s, already in the host's world unit. */
  speed: number;
  /** No walking: the figure is where it should be, facing its way. */
  reducedMotion?: boolean;
}

/** A new figure: at `from` (a sub-agent appears at its parent, M:3658), else on its target. */
export function spawnWalker(target: WalkTarget, from?: Point3): Walker {
  const at = from ?? target;
  return { x: at.x, y: at.y, z: at.z, yaw: target.yaw ?? 0, phase: 0, moving: false };
}

/** Turn `from` toward `to` by the fraction `k` along the shorter way round. */
export function easeAngle(from: number, to: number, k: number): number {
  const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + delta * Math.min(1, Math.max(0, k));
}

/** The yaw that faces the figure's front (−Z in its body) along (dx, dz). */
export const headingOf = (dx: number, dz: number): number => Math.atan2(-dx, -dz);

/**
 * One frame of walking toward the target, `dt` seconds. Moves at most `speed·dt` (never overshoots; the stride that ends inside the arrival radius lands on the target), turns toward the
 * way it goes and, once arrived, toward the target's own yaw. Reduced motion snaps to the target and its yaw.
 */
export function stepWalker(walker: Walker, target: WalkTarget, dt: number, options: StepOptions): Walker {
  if (options.reducedMotion) return { x: target.x, y: target.y, z: target.z, yaw: target.yaw ?? walker.yaw, phase: walker.phase, moving: false };
  const dx = target.x - walker.x, dz = target.z - walker.z, dist = Math.hypot(dx, dz);
  const moving = dist > ARRIVE_EPSILON;
  // Arriving (it was walking, now inside the arrival radius) lands on the target instead of stopping short of it; a figure
  // already standing inside the radius stays where it is.
  const arriving = !moving && walker.moving;
  const step = moving ? Math.min(dist, options.speed * dt) / dist : arriving ? 1 : 0;
  const goal = moving ? headingOf(dx, dz) : target.yaw;
  return {
    x: walker.x + dx * step,
    y: walker.y + (target.y - walker.y) * Math.min(1, dt * RISE_EASE),
    z: walker.z + dz * step,
    yaw: goal === undefined ? walker.yaw : easeAngle(walker.yaw, goal, dt * YAW_EASE),
    phase: walker.phase + dt * (moving ? WALK_PHASE_RATE : IDLE_PHASE_RATE),
    moving,
  };
}

/** What a figure is doing with its body this frame. */
export type FigurePose = "walking" | "sitting" | AgentLiveState;

/** Walking outranks everything; a paused figure holds its paused pose even at a desk; a seated figure sits; otherwise its live state is its pose. */
export function poseFor(live: AgentLiveState, walker: Pick<Walker, "moving">, target: Pick<WalkTarget, "seated">): FigurePose {
  if (walker.moving) return "walking";
  if (live === "paused") return "paused";
  if (target.seated) return "sitting";
  return live;
}

/** Joint angles (radians, about X unless named) and how far the body lowers. Same shape as stage3d's `AvatarJointAngles`. */
export interface Limbs {
  headX: number;
  headY: number;
  armL: number;
  armR: number;
  legL: number;
  legR: number;
  drop: number;
}

const STILL: Limbs = { headX: 0, headY: 0, armL: 0, armR: 0, legL: 0, legR: 0, drop: 0 };
/** The paused pose: the head bows and the hands fold in front (radians). */
const PAUSED_HEAD = 0.35;
const PAUSED_ARMS = -0.45;

/**
 * The pose's joints at walk phase `phase` and clock `now` (seconds), after M:3674-3681: walking swings legs and arms in
 * opposition; editing types (both arms forward, quick alternation); reading nods over the page; thinking turns its head;
 * running raises one arm and taps with the other; sitting folds its legs. Reduced motion keeps each pose, unmoving.
 */
export function limbsFor(pose: FigurePose, phase: number, now: number, reducedMotion = false): Limbs {
  const wave = (rate: number, amp: number, cos = false) => (reducedMotion ? 0 : (cos ? Math.cos(now * rate) : Math.sin(now * rate)) * amp);
  switch (pose) {
    case "walking": {
      const swing = reducedMotion ? 0 : Math.sin(phase) * SWING;
      return { ...STILL, legL: swing, legR: -swing, armL: -swing, armR: swing };
    }
    case "sitting":
      return { ...STILL, legL: SIT_LEGS, legR: SIT_LEGS, drop: SIT_DROP };
    case "editing":
      return { ...STILL, armL: -1.1 + wave(18, 0.18), armR: -1.1 + wave(18, 0.18, true) };
    case "reading":
      return { ...STILL, headX: 0.2 + wave(1.3, 0.05) };
    case "thinking":
      return { ...STILL, headY: wave(1.6, 0.35) };
    case "running":
      return { ...STILL, armR: -1.3, armL: -1.3 + wave(20, 0.15) };
    case "paused":
      // Held by a Pause: head bowed, hands folded in front, unmoving until Resume.
      return { ...STILL, headX: PAUSED_HEAD, armL: PAUSED_ARMS, armR: PAUSED_ARMS };
    default:
      return STILL;
  }
}

/** Whether a pose moves on its own (so the host keeps drawing frames while it shows). */
export function poseAnimates(pose: FigurePose, reducedMotion = false): boolean {
  if (reducedMotion) return false;
  return pose === "walking" || pose === "editing" || pose === "reading" || pose === "thinking" || pose === "running" || pose === "waiting";
}

/** The ground ring under a figure (M:3686-3688): bigger when selected or waiting, and a waiting ring pulses. */
export function ringLook(live: AgentLiveState, selected: boolean, now: number, reducedMotion = false): { scale: number; strength: number } {
  const waiting = live === "waiting";
  const pulse = waiting && !reducedMotion ? Math.sin(now * 7) : 0;
  return {
    scale: selected || waiting ? 1.3 + 0.12 * pulse : 1,
    strength: waiting ? 0.55 + 0.45 * pulse : selected ? 0.95 : 0.5,
  };
}

/** Ease an opacity toward `want` (M:3684); reduced motion lands at once. */
export function stepFade(current: number, want: number, dt: number, reducedMotion = false): number {
  return reducedMotion ? want : current + (want - current) * Math.min(1, dt * FADE_RATE);
}
