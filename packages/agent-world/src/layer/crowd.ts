/**
 * Instanced crowd positions. Agents with a focus stand at that slot; the rest fill a grid.
 * Pure: no mesh, no DOM. The host writes `packInstanceMatrices` into an instanced mesh.
 */
import { ANCHOR_OFFSET, CROWD_COLUMNS, CROWD_SPACING } from "./constants.js";
import type { InstancePose, LayerAgent, SlotPosition } from "./types.js";

export interface CrowdOrigin {
  x: number;
  y: number;
  z: number;
}

export interface CrowdOptions {
  origin?: CrowdOrigin;
  spacing?: number;
  columns?: number;
  anchorOffset?: { x: number; y: number; z: number };
}

const ZERO: CrowdOrigin = { x: 0, y: 0, z: 0 };

export function slotMap(slots: readonly SlotPosition[]): Map<string, SlotPosition> {
  return new Map(slots.map((slot) => [slot.id, slot]));
}

/** Yaw that points the stage avatar's front (−Z in its Y-up body) at the target. */
export function yawToward(from: CrowdOrigin, target: CrowdOrigin): number {
  return Math.atan2(from.x - target.x, from.z - target.z);
}

/**
 * One pose per agent, in input order, so the instance index stays stable across frames
 * when the agent list does not reorder.
 */
export function crowdPositions(agents: readonly LayerAgent[], slots: readonly SlotPosition[], options: CrowdOptions = {}): InstancePose[] {
  const origin = options.origin ?? ZERO;
  const spacing = options.spacing ?? CROWD_SPACING;
  const columns = Math.max(1, options.columns ?? CROWD_COLUMNS);
  const offset = options.anchorOffset ?? ANCHOR_OFFSET;
  const byId = slotMap(slots);
  const occupancy = new Map<string, number>();
  const used = new Map<string, number>();
  const doorOf = (slot: SlotPosition) => [slot.x, slot.y, slot.z].join(',');
  for (const agent of agents) {
    const slot = agent.focus && byId.get(agent.focus);
    if (slot) { const door = doorOf(slot); occupancy.set(door, (occupancy.get(door) ?? 0) + 1); }
  }
  let crowd = 0;
  return agents.map((agent, index) => {
    const slot = agent.focus ? byId.get(agent.focus) : undefined;
    if (slot) {
      const door = doorOf(slot), order = used.get(door) ?? 0;
      used.set(door, order + 1);
      const spread = (order - (occupancy.get(door)! - 1) / 2) * spacing;
      const at = { x: slot.x + offset.x + spread, y: slot.y + offset.y, z: slot.z + offset.z };
      return { agentId: agent.id, index, ...at, yaw: yawToward(at, slot) };
    }
    const column = crowd % columns;
    const row = Math.floor(crowd / columns);
    crowd += 1;
    return {
      agentId: agent.id,
      index,
      x: origin.x + column * spacing,
      y: origin.y,
      z: origin.z + row * spacing,
      yaw: 0,
    };
  });
}

/** Column-major 4×4, rotation about Y, translation in elements 12–14. Writes `poses.length * 16` floats. */
export function packInstanceMatrices(poses: readonly InstancePose[], target?: Float32Array): Float32Array {
  const out = target && target.length >= poses.length * 16 ? target : new Float32Array(poses.length * 16);
  for (let i = 0; i < poses.length; i += 1) {
    const pose = poses[i]!;
    const o = i * 16;
    const c = Math.cos(pose.yaw);
    const s = Math.sin(pose.yaw);
    out[o] = c;
    out[o + 1] = 0;
    out[o + 2] = -s;
    out[o + 3] = 0;
    out[o + 4] = 0;
    out[o + 5] = 1;
    out[o + 6] = 0;
    out[o + 7] = 0;
    out[o + 8] = s;
    out[o + 9] = 0;
    out[o + 10] = c;
    out[o + 11] = 0;
    out[o + 12] = pose.x;
    out[o + 13] = pose.y;
    out[o + 14] = pose.z;
    out[o + 15] = 1;
  }
  return out;
}
