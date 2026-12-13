/**
 * Which workforce agent a DUE CANVAS OBJECT stands for (WC-G023) — the ONE resolver the cloud wake (API: the container is
 * handed exactly these agents) and the board's scheduled Play (`runDueObjects` / `runDueAgents`, `dueRun.ts`) both use.
 *
 * An agent card's identity is `content.agentRef` (the board persists `content = {...node.data}`). A card seated from a
 * manifest agent carries `manifest:<id>`; a card with another ref (a roster agent) or none falls back to its ref, `agentName`
 * or `title` equalling a manifest agent id (case-insensitive). Anything that is not an agent card, or matches no agent, is
 * UNSUPPORTED and is reported by name — never counted as run.
 *
 * Pure: no I/O, no text for a person beyond {@link unsupportedLine}'s English diagnostic. The caller reads the objects and
 * the manifest's agent ids.
 */
import { manifestAgentIdOf } from "./agentRef.js";

/** The fields of a saved object this reads (`CreationSessionObject`, structural). */
export interface DueObjectRow {
  id: string;
  kind: string;
  content: unknown;
}

/** One agent to direct at this wake. */
export interface DueAgent {
  objectId: string;
  agentId: string;
  /** What the agent is asked to do: the card's own brief, else its title. */
  brief: string;
}

/** A due object that cannot run, and why. */
export interface DueUnsupported {
  objectId: string;
  title: string;
  kind: string;
  reason: "not-agent" | "no-match";
}

export interface DueResolution {
  agents: DueAgent[];
  unsupported: DueUnsupported[];
}

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);

/** The title a card shows. */
export function dueTitleOf(object: DueObjectRow): string {
  const card = isRecord(object.content) ? object.content : {};
  return text(card.title) ?? text(card.agentName) ?? object.id;
}

/** The request an agent card is directed with: its own description or brief, else its title. */
export function dueRequestOf(object: DueObjectRow): string {
  const card = isRecord(object.content) ? object.content : {};
  return text(card.description) ?? text(card.brief) ?? `Run "${dueTitleOf(object)}" as scheduled.`;
}

/** The manifest agent an agent card stands for, or null. */
export function agentIdForCard(object: DueObjectRow, agentIds: readonly string[]): string | null {
  const card = isRecord(object.content) ? object.content : {};
  const fromRef = manifestAgentIdOf(text(card.agentRef));
  if (fromRef && agentIds.includes(fromRef)) return fromRef;
  // A bare ref (a roster card whose ref IS the agent's id), then the card's own name and title.
  const wanted = [text(card.agentRef), text(card.agentName), text(card.title)].filter((value): value is string => value !== null).map((value) => value.toLowerCase());
  return agentIds.find((id) => wanted.includes(id.toLowerCase())) ?? null;
}

export function resolveDueObjects(objects: readonly DueObjectRow[], agentIds: readonly string[]): DueResolution {
  const agents: DueAgent[] = [];
  const unsupported: DueUnsupported[] = [];
  for (const object of objects) {
    const title = dueTitleOf(object);
    if (object.kind !== "agent") {
      unsupported.push({ objectId: object.id, title, kind: object.kind, reason: "not-agent" });
      continue;
    }
    const agentId = agentIdForCard(object, agentIds);
    if (!agentId) {
      unsupported.push({ objectId: object.id, title, kind: object.kind, reason: "no-match" });
      continue;
    }
    agents.push({ objectId: object.id, agentId, brief: dueRequestOf(object) });
  }
  return { agents, unsupported };
}

/** One diagnostic line for an unsupported object; `place` names where the run happens ("the container", "the cloud"). */
export function unsupportedLine(entry: DueUnsupported, place: string): string {
  return entry.reason === "not-agent"
    ? `${entry.title}: a ${entry.kind} card has nothing to run in ${place}`
    : `${entry.title}: no agent of the workforce matches this card`;
}
