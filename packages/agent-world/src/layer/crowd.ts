/**
 * Instanced crowd positions. Agents with a focus stand at that slot; the rest fill a grid.
 * Pure: no mesh, no DOM. The host writes `packInstanceMatrices` into an instanced mesh.
 */
import { ANCHOR_OFFSET, CROWD_COLUMNS, CROWD_SPACING, FOLLOW_BEHIND, FOLLOW_SPREAD } from "./constants.js";
import type { InstancePose, LayerAgent, Seat, SlotPosition } from "./types.js";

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
  /** Seats (room furniture), taken in order by the agents with nowhere else to stand, before the grid. */
  seats?: readonly Seat[];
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
 * A spot `spread` along a door, sideways to the way it faces `look` (mockup M:1880-1881: `side = [dir.z, −dir.x]`), so the
 * agents sharing a door stand in a row across it rather than in one another.
 */
export function atDoor(door: { x: number; z: number }, look: { x: number; z: number }, spread: number): { x: number; z: number } {
  const dx = look.x - door.x, dz = look.z - door.z, length = Math.hypot(dx, dz);
  if (length === 0) return { x: door.x + spread, z: door.z };
  return { x: door.x + (dz / length) * spread, z: door.z - (dx / length) * spread };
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
  const present = new Set(agents.map((agent) => agent.id));
  // A sub-agent with nowhere of its own to stand follows the agent that started it.
  const follows = (agent: LayerAgent): boolean => !!agent.parentId && agent.parentId !== agent.id && present.has(agent.parentId) && !(agent.focus && byId.get(agent.focus));
  const seats = options.seats ?? [];
  let crowd = 0;
  let seated = 0;
  const poses = agents.map((agent, index): InstancePose => {
    const slot = agent.focus ? byId.get(agent.focus) : undefined;
    if (slot) {
      const door = doorOf(slot), order = used.get(door) ?? 0;
      used.set(door, order + 1);
      const spread = (order - (occupancy.get(door)! - 1) / 2) * spacing;
      if (slot.look) return { agentId: agent.id, index, ...atDoor(slot, slot.look, spread), y: slot.y, yaw: yawToward(slot, { ...slot.look, y: slot.y }) };
      const at = { x: slot.x + offset.x + spread, y: slot.y + offset.y, z: slot.z + offset.z };
      return { agentId: agent.id, index, ...at, yaw: yawToward(at, slot) };
    }
    if (follows(agent)) return { agentId: agent.id, index, x: 0, y: 0, z: 0, yaw: 0 };
    const seat = seats[seated];
    if (seat) {
      seated += 1;
      return { agentId: agent.id, index, x: seat.x, y: seat.y ?? origin.y, z: seat.z, yaw: seat.yaw, seated: true };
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
  return placeFollowers(agents, poses, follows, spacing);
}

/**
 * Followers stand in a row behind the agent that started them, facing the way it faces. A chain (a sub-agent's
 * sub-agent) resolves parent first; a parent cycle (bad data) is broken where it closes, never looped.
 */
function placeFollowers(agents: readonly LayerAgent[], poses: InstancePose[], follows: (agent: LayerAgent) => boolean, spacing: number): InstancePose[] {
  const at = new Map(poses.map((pose) => [pose.agentId, pose]));
  const byId = new Map(agents.map((agent) => [agent.id, agent]));
  const rank = new Map<string, number>();
  const counts = new Map<string, number>();
  for (const agent of agents) if (follows(agent)) { rank.set(agent.id, counts.get(agent.parentId!) ?? 0); counts.set(agent.parentId!, (rank.get(agent.id) ?? 0) + 1); }
  const done = new Set<string>();
  const place = (agent: LayerAgent, path: Set<string>): void => {
    if (done.has(agent.id) || !follows(agent) || path.has(agent.id)) return;
    path.add(agent.id);
    const parent = byId.get(agent.parentId!)!;
    place(parent, path);
    const lead = at.get(parent.id)!, pose = at.get(agent.id)!;
    const n = counts.get(parent.id)!, k = rank.get(agent.id)!;
    const side = (k - (n - 1) / 2) * spacing * FOLLOW_SPREAD, back = spacing * FOLLOW_BEHIND;
    const c = Math.cos(lead.yaw), s = Math.sin(lead.yaw);
    // The figure's front is −Z in its body: "behind" is +Z, turned by its yaw.
    pose.x = lead.x + side * c + back * s;
    pose.z = lead.z - side * s + back * c;
    pose.y = lead.y;
    pose.yaw = lead.yaw;
    done.add(agent.id);
  };
  for (const agent of agents) place(agent, new Set());
  return poses;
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
