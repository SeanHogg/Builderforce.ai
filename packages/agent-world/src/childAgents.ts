/**
 * A run's delegated children, as the world sees them: ONE mapping every host reads (the editor's child registry, the web's run store),
 * so a sub-agent joins under its owner, a review's crew walks in at the city gate and a finished child leaves the same way everywhere.
 */
import { clipText } from "@builderforce/spend-contract";
import { isReviewCrewRole, type ProtocolBody } from "./protocol.js";

/** One delegated child as a host knows it: its agent id, its owner's, and the slice it was handed. */
export interface ChildAgent {
  agentId: string;
  /** The owner run's agent id: the figure appears at it and walks out. */
  parentId: string;
  name?: string;
  /** The delegated role of its slice (`spawn_agent`'s role); a review or verify slice is one of a review's crew. */
  role?: string;
  /** What it was asked to do: its task in the world. */
  label?: string;
}

/**
 * Pure: the events for a run's child list (the whole live list each time), given the child agents already known. A new child joins
 * under its owner (with its task); a known one says nothing; a known one no longer listed has finished and leaves.
 */
export function mapChildAgents(children: readonly ChildAgent[], known: ReadonlySet<string>): { bodies: ProtocolBody[]; ids: Set<string> } {
  const bodies: ProtocolBody[] = [];
  const ids = new Set<string>();
  for (const child of children) {
    const { agentId } = child;
    ids.add(agentId);
    if (known.has(agentId)) continue;
    // A review or verify slice is one of the review's crew: its figure walks in through the city gate.
    bodies.push({ type: "agent.joined", agentId, role: "child", ...(child.name ? { name: child.name } : {}), parentId: child.parentId, source: "child", ...(isReviewCrewRole(child.role) ? { crew: true as const } : {}) });
    if (child.label) bodies.push({ type: "agent.status", agentId, task: clipText(child.label) });
  }
  for (const agentId of known) if (!ids.has(agentId)) bodies.push({ type: "agent.left", agentId, reason: "finished" });
  return { bodies, ids };
}
