/**
 * WHO AN AGENT IS ON SCREEN: the one area table of the built-in agents, and the one rule that decides an agent's colour.
 *
 * An agent wears the colour of its AREA on every surface: its figure, its plate, its timeline lane, its mark in a chat and in a
 * list. An agent whose area nobody knows (a chat's own run, a sub-agent) keeps a colour of its own from its id, so it is still
 * told apart. Pure, with no imports: the API, both chats and the 3D stage read it.
 */

/** The areas an agent can work for, in the order every list shows them. */
export const AGENT_AREAS = ["idea", "make", "run", "measure", "reach"] as const;
export type AgentArea = (typeof AGENT_AREAS)[number];

export const isAgentArea = (value: unknown): value is AgentArea => (AGENT_AREAS as readonly unknown[]).includes(value);

export interface BuiltinAgent {
  /** `ide_agents.builtin_kind`. Its workspace row's id is this with dashes, `-t` and the workspace's number (`cto-t12`). */
  kind: string;
  area: AgentArea;
  /** Leads its area; the others are its specialists. */
  lead?: true;
  /** The seat it fills, and that seat's domain: how it is named (`seat:finance`) before a workspace has a row for it. */
  seat?: string;
  domain?: string;
}

/** Every built-in agent and the area it works for. A lead stands first in its area. */
export const BUILTIN_AGENT_AREAS: readonly BuiltinAgent[] = [
  { kind: "ceo", area: "idea", lead: true, seat: "CEO", domain: "investor" },
  { kind: "product_manager", area: "idea" },
  { kind: "product_owner", area: "idea" },
  { kind: "designer", area: "idea" },
  { kind: "cto", area: "make", lead: true, seat: "CTO" },
  { kind: "manager", area: "make", seat: "Manager", domain: "delivery" },
  { kind: "validator", area: "make" },
  { kind: "qa_tester", area: "make" },
  { kind: "pr_reconciler", area: "make" },
  { kind: "incident_manager", area: "make", seat: "Support", domain: "support" },
  { kind: "cro", area: "run", lead: true, seat: "CRO", domain: "revenue" },
  { kind: "recruiter", area: "run", seat: "Recruiter", domain: "hiring" },
  { kind: "hr", area: "run", seat: "HR", domain: "people" },
  { kind: "operations", area: "run", seat: "Operations", domain: "operations" },
  { kind: "cfo", area: "measure", lead: true, seat: "CFO", domain: "finance" },
  { kind: "security", area: "measure", seat: "Security", domain: "governance" },
  { kind: "compliance_auditor", area: "measure" },
  { kind: "counsel", area: "measure", seat: "Counsel", domain: "legal" },
  { kind: "cmo", area: "reach", lead: true, seat: "CMO", domain: "growth" },
];

/** What is known about an agent when it is drawn. */
export interface AgentIdentity {
  id: string;
  /** The workspace's own id of the agent a run works as. */
  agentRef?: string | null | undefined;
  /** The area somebody gave it; a built-in agent's is in the table. */
  area?: AgentArea | null | undefined;
}

const BY_KIND = new Map(BUILTIN_AGENT_AREAS.map((agent) => [agent.kind, agent]));
const BY_DOMAIN = new Map(BUILTIN_AGENT_AREAS.flatMap((agent) => (agent.domain ? [[agent.domain, agent] as const] : [])));
const BY_SEAT = new Map(BUILTIN_AGENT_AREAS.flatMap((agent) => (agent.seat ? [[agent.seat, agent] as const] : [])));

/** The built-in agent a ref names: its workspace row (`cto-t12`), its seat (`seat:finance`) or its kind. */
export function builtinAgentOf(ref: string | null | undefined): BuiltinAgent | undefined {
  if (!ref) return undefined;
  if (ref.startsWith("seat:")) return BY_DOMAIN.get(ref.slice("seat:".length));
  const row = /^([a-z]+(?:-[a-z]+)*)-t\d+$/.exec(ref);
  return BY_KIND.get(row ? row[1]!.replace(/-/g, "_") : ref);
}

/** The built-in agent that fills a seat ("CFO"). */
export const builtinAgentInSeat = (seat: string | null | undefined): BuiltinAgent | undefined => (seat ? BY_SEAT.get(seat) : undefined);

const asIdentity = (agent: string | AgentIdentity): AgentIdentity => (typeof agent === "string" ? { id: agent } : agent);

/** The area an agent works for, or undefined when nobody knows. */
export function agentAreaOf(agent: string | AgentIdentity): AgentArea | undefined {
  const { id, agentRef, area } = asIdentity(agent);
  return area ?? (builtinAgentOf(agentRef) ?? builtinAgentOf(id))?.area;
}

/** Colours an agent without an area can have (`--stage-agent-1` … `--stage-agent-7`, the mockup's PALETTE). */
export const AGENT_PALETTE_SIZE = 7;

/** The slot an agent without an area has: a hash of its id, so it keeps its colour on every render and in every surface. */
export function agentColourIndex(agentId: string): number {
  let hash = 0;
  for (let i = 0; i < agentId.length; i++) hash = (hash * 31 + agentId.charCodeAt(i)) | 0;
  return Math.abs(hash) % AGENT_PALETTE_SIZE;
}

/** Every colour an agent can have, by slot: the palette, then one per area. `hex` is the dark theme's, for a host that cannot read CSS. */
export const AGENT_COLOUR_SLOTS: readonly { token: string; hex: string }[] = [
  { token: "--stage-agent-1", hex: "#4c8dff" },
  { token: "--stage-agent-2", hex: "#22b8c7" },
  { token: "--stage-agent-3", hex: "#e0a429" },
  { token: "--stage-agent-4", hex: "#a371f7" },
  { token: "--stage-agent-5", hex: "#2fb36b" },
  { token: "--stage-agent-6", hex: "#46c486" },
  { token: "--stage-agent-7", hex: "#7bd389" },
  { token: "--stage-idea", hex: "#fbbf24" },
  { token: "--stage-make", hex: "#4d9eff" },
  { token: "--stage-run", hex: "#34d399" },
  { token: "--stage-measure", hex: "#a78bfa" },
  { token: "--stage-reach", hex: "#ec4899" },
];

/** THE colour rule: an agent's slot in `AGENT_COLOUR_SLOTS`, its area's when it has one. */
export function agentColourSlot(agent: string | AgentIdentity): number {
  const area = agentAreaOf(agent);
  return area ? AGENT_PALETTE_SIZE + AGENT_AREAS.indexOf(area) : agentColourIndex(asIdentity(agent).id);
}

/** An agent's colour as a theme token (`--stage-make`). */
export const agentColourToken = (agent: string | AgentIdentity): string => AGENT_COLOUR_SLOTS[agentColourSlot(agent)]!.token;

/** An agent's colour as a CSS value. The literal is used only on a page that does not load the theme's tokens. */
export function agentColourCss(agent: string | AgentIdentity): string {
  const { token, hex } = AGENT_COLOUR_SLOTS[agentColourSlot(agent)]!;
  return `var(${token}, ${hex})`;
}
