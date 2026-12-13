/**
 * Tethers: a line from an agent to the slot its focus names. No line when the focus has no
 * slot in this placement, or when the agent is already on that slot. Pure.
 */
import { TETHER_EPSILON } from "./constants.js";
import type { InstancePose, LayerAgent, SlotPosition, Tether } from "./types.js";
import { slotMap } from "./crowd.js";

function apart(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): boolean {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz > TETHER_EPSILON * TETHER_EPSILON;
}

export function tethers(agents: readonly LayerAgent[], poses: readonly InstancePose[], slots: readonly SlotPosition[]): Tether[] {
  const at = new Map(poses.map((pose) => [pose.agentId, pose]));
  const bySlot = slotMap(slots);
  const lines: Tether[] = [];
  for (const agent of agents) {
    if (!agent.focus) continue;
    const slot = bySlot.get(agent.focus);
    const pose = at.get(agent.id);
    if (!slot || !pose) continue;
    const from = { x: pose.x, y: pose.y, z: pose.z };
    if (!apart(from, slot)) continue;
    lines.push({ agentId: agent.id, focusId: agent.focus, from, to: { x: slot.x, y: slot.y, z: slot.z } });
  }
  return lines;
}
