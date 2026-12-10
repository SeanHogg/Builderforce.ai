import { AGENT_BUDGET_KEYS } from '@seanhogg/builderforce-webcontainers-core';
import { MANIFEST_READ_PATHS } from '@builderforce/app-detect/manifest';
import { canvasAppFiles } from '../canvasApp';

/**
 * THE APP'S DECLARED AGENTS — the `agents` section of the session app's manifest
 * (`.builderforce/builderforce.json`, W12), read off the board's own code card.
 *
 * The manifest is a file of the app, and the app's files ARE the board's code cards
 * (`canvasAppFiles`), so this reads the same file the App surface runs — never a second
 * copy. The canonical path wins over a legacy root manifest, in `MANIFEST_READ_PATHS`
 * order, exactly as every other reader of the manifest picks it.
 *
 * The file is untrusted input: a declaration that is not an object is skipped, and every
 * field is read loosely. Validation (roles, ceilings) is the runtime's; this only says
 * what the room may show and which agent a station stands for.
 *
 * Pure: no React, no I/O.
 */

export interface ManifestAgent {
  /** The declaration's key — the agent's id in the manifest. */
  id: string;
  role: string | null;
  workload: string | null;
  /** Project-relative path to the agent's instructions. */
  instructions: string | null;
  tools: string[];
  skills: string[];
  memory: string | null;
}

/** The declaration fields a reading lists, in order. `role` always; the rest when declared. */
export const MANIFEST_AGENT_DECLARATION_FIELDS = ['role', 'workload', 'instructions', 'memory'] as const satisfies readonly (keyof ManifestAgent)[];

export type ManifestAgentDeclarationField = (typeof MANIFEST_AGENT_DECLARATION_FIELDS)[number];

/** The declaration as field/value rows: the role always (`noRole` when it declares none), then each other field it has. */
export function manifestAgentDeclarationRows(agent: ManifestAgent, noRole: string): Array<readonly [ManifestAgentDeclarationField, string]> {
  return MANIFEST_AGENT_DECLARATION_FIELDS.flatMap((field) => {
    const value = agent[field] ?? (field === 'role' ? noRole : null);
    return value ? [[field, value] as const] : [];
  });
}

export { AGENT_BUDGET_KEYS, ENV_TOOL_KEYS, TOOL_KEY_PATTERN } from '@seanhogg/builderforce-webcontainers-core';

export type AgentBudgetKey = (typeof AGENT_BUDGET_KEYS)[number];

type BoardNodes = ReadonlyArray<{ id: string; data: Readonly<Record<string, unknown>> }>;

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.flatMap((entry) => (text(entry) ? [text(entry)!] : [])) : [];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** A manifest's parsed JSON object, or null when there is none or it does not parse (untrusted input). */
function parsedManifest(source: string | null | undefined): Record<string, unknown> | null {
  if (!source) return null;
  try {
    const parsed: unknown = JSON.parse(source);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** The manifest's parsed JSON, or null when the board holds none (or it does not parse). */
function boardManifest(nodes: BoardNodes): Record<string, unknown> | null {
  const files = canvasAppFiles(nodes as ReadonlyArray<{ id: string; data: { [key: string]: unknown; kind: string } }>);
  const file = MANIFEST_READ_PATHS.map((path) => files.find((candidate) => candidate.path === path)).find(Boolean);
  return file ? parsedManifest(file.source) : null;
}

/**
 * One declaration (`agents.<id>`) as the room reads it. Exported so the declaration form
 * previews a draft through the SAME reading the agent station will apply once it is written.
 */
export function readManifestAgent(id: string, declaration: Readonly<Record<string, unknown>>): ManifestAgent {
  return {
    id,
    role: text(declaration.role),
    workload: text(declaration.workload),
    instructions: text(declaration.instructions),
    tools: strings(declaration.tools),
    skills: strings(declaration.skills),
    memory: text(declaration.memory),
  };
}

/**
 * Every agent the session app's manifest declares, in declaration order.
 *
 * The manifest is the board's code card when the app's files are cards; otherwise `appManifest`, the text of the
 * session app's WORKSPACE manifest (a starter kit's app keeps its files in a workspace, not on cards —
 * `useAppManifestText`). The cards win: they are the files the board itself shows.
 */
export function manifestAgents(nodes: BoardNodes, appManifest?: string | null): ManifestAgent[] {
  const agents = (boardManifest(nodes) ?? parsedManifest(appManifest))?.agents;
  if (!isRecord(agents)) return [];
  return Object.entries(agents).flatMap(([id, declaration]) => (isRecord(declaration) && id.trim() ? [readManifestAgent(id, declaration)] : []));
}

// ---------------------------------------------------------------------------
// THE PROJECTION — one manifest agent, one agent node (Agent World convergence, phase C).
// ---------------------------------------------------------------------------

/** The key a manifest agent is read by on every surface (board card, room figure + desk, chat): `manifest:<id>`. */
export const MANIFEST_AGENT_REF_PREFIX = 'manifest:';
export const manifestAgentRef = (agentId: string): string => `${MANIFEST_AGENT_REF_PREFIX}${agentId}`;
export const isManifestAgentRef = (ref: string | null | undefined): ref is string => typeof ref === 'string' && ref.startsWith(MANIFEST_AGENT_REF_PREFIX);
/** The declaration id a `manifest:<id>` ref names, or null when it is not one. */
export const manifestAgentIdOf = (ref: string | null | undefined): string | null => (isManifestAgentRef(ref) ? ref.slice(MANIFEST_AGENT_REF_PREFIX.length) || null : null);

/**
 * A manifest agent as an agent NODE: the shape a board agent card has (`kind: 'agent'`, a title, an `agentRef`), so
 * every reader of agent cards (`boardAgents`, the room's occupants, mentions, the team strip) reads it unchanged.
 *
 * A READ-ONLY projection, never persisted: the manifest is the only record (decision 3). `projected: true` is how a
 * writer tells it apart from a card — an edit to it is an edit to the manifest, not to the node.
 */
export interface ManifestAgentNode {
  /** `manifest:<id>` — the agent's one identity on every surface. */
  id: string;
  data: {
    kind: 'agent';
    title: string;
    agentName: string;
    agentRef: string;
    /** What the declaration says the agent does (its role, else its workload), when it says. */
    subtitle?: string;
    role?: string;
    projected: true;
    /** The declaration, as read (`readManifestAgent`). */
    manifestAgent: ManifestAgent;
  };
}

/** Every manifest agent as its agent node, in declaration order. Pure — the one projection every surface reads. */
export function manifestAgentNodes(agents: readonly ManifestAgent[]): ManifestAgentNode[] {
  return agents.map((agent) => {
    const role = agent.role ?? agent.workload ?? undefined;
    const ref = manifestAgentRef(agent.id);
    return {
      id: ref,
      data: { kind: 'agent', title: agent.id, agentName: agent.id, agentRef: ref, ...(role ? { subtitle: role, role } : {}), projected: true, manifestAgent: agent },
    };
  });
}

/** The session app's agents as nodes — `manifestAgentNodes(manifestAgents(nodes, appManifest))`. */
export function appManifestAgentNodes(nodes: BoardNodes, appManifest?: string | null): ManifestAgentNode[] {
  return manifestAgentNodes(manifestAgents(nodes, appManifest));
}

/** Whether a board node is a projected manifest agent (not a card the board holds). */
export function isProjectedAgentNode(node: { data: Readonly<Record<string, unknown>> }): boolean {
  return node.data.projected === true && node.data.kind === 'agent';
}

/** The declaration a projected node carries, or null for any other node. */
export function projectedManifestAgent(node: { data: Readonly<Record<string, unknown>> }): ManifestAgent | null {
  return isProjectedAgentNode(node) && isRecord(node.data.manifestAgent) ? node.data.manifestAgent as unknown as ManifestAgent : null;
}

/** Board spacing for projected agent cards — a column to the right of everything on the board. */
export const MANIFEST_AGENT_CARD_GAP = 120;
export const MANIFEST_AGENT_CARD_STEP = 160;

/** A projected agent node as the BOARD renders it: a card that stands where it is put and cannot be dragged, wired or deleted. */
export interface ManifestAgentCard extends ManifestAgentNode {
  type: 'creation';
  position: { x: number; y: number };
  draggable: false;
  deletable: false;
  connectable: false;
}

/**
 * The projected agents as board cards: one column right of the board's visible objects, top-aligned with them (at the
 * origin on an empty board). Derived every render — a projection has no stored position, and nothing a person does to
 * the board writes one.
 */
export function manifestAgentCards(
  board: ReadonlyArray<{ position: { x: number; y: number }; width?: number | null; measured?: { width?: number }; hidden?: boolean }>,
  agentNodes: readonly ManifestAgentNode[],
): ManifestAgentCard[] {
  const shown = board.filter((node) => node.hidden !== true);
  const right = shown.length ? Math.max(...shown.map((node) => node.position.x + (node.measured?.width ?? node.width ?? 0))) + MANIFEST_AGENT_CARD_GAP : 0;
  const top = shown.length ? Math.min(...shown.map((node) => node.position.y)) : 0;
  return agentNodes.map((node, index) => ({
    ...node,
    type: 'creation',
    position: { x: right, y: top + index * MANIFEST_AGENT_CARD_STEP },
    draggable: false,
    deletable: false,
    connectable: false,
  }));
}
