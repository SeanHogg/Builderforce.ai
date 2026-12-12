/**
 * Grant PRE-APPROVAL: what an owner approves ahead of time so an UNATTENDED run (a scheduled cloud run) can accept the
 * workforce's grant review on their behalf, and exactly how far that approval reaches (WC-G020).
 *
 * The grant review (`grants.ts`) waits for a person's Accept. A scheduled run has no person, so it used to fail whenever
 * the workforce awaited review. The owner now approves the manifest's declared grants when saving the schedule; the
 * approval is the grant set they SAW plus its fingerprint, and a run accepts only what that set covers:
 *
 *  - {@link grantFingerprint}     a stable stamp of a grant set (order-insensitive, the workforce's NAME excluded)
 *  - {@link parseRequestedGrants} the structural check of a grant set that arrives as untrusted JSON (the API's save)
 *  - {@link grantsOutsideApproval} / {@link approvalCovers}  is this run's grant set WITHIN the approved one — "within"
 *    means nothing is asked for beyond it (a narrower manifest still runs; a wider one does not)
 *  - {@link GRANTS_NEEDS_REAPPROVAL_MESSAGE}  the run's clear failure detail when it is not
 *
 * ONE place: the API validates a save with these, the run accepts with these, the settings UI shows "needs re-approval"
 * with these. Pure: no I/O, and only TYPES are imported, so the API can alias this subpath without loading the package.
 */
import type { AgentGrant, ExternalActionGrant, RequestedGrants, SourceGrant } from "./grantTypes.js";

/** What a stored approval holds: the grant set the owner saw, and the stamp taken of it. */
export interface GrantApproval {
  fingerprint: string;
  grants: RequestedGrants;
  /** The member who approved. */
  approvedBy: string;
  /** ISO time. */
  approvedAt: string;
}

/** What an unattended run says when it was asked for more than the owner approved (or nothing was approved). */
export const GRANTS_NEEDS_REAPPROVAL_MESSAGE = "needs re-approval: the workforce asks for grants the schedule's owner has not approved";
export const GRANTS_NOT_APPROVED_MESSAGE = "blocked: the workforce's grants need a person's review, and this schedule has no approval for them";

const AUTONOMY_RANK = { advisory: 0, supervised: 1, autonomous: 2 } as const;
const EFFECT_RANK = { blocked: 0, approval: 1, allowed: 2 } as const;

const sorted = (values: readonly string[]): string[] => [...values].sort();
const byKey = <T,>(items: readonly T[], key: (item: T) => string): T[] => [...items].sort((a, b) => key(a).localeCompare(key(b)));

/** The grant set in its canonical form: ordered, and without the workforce's name (renaming a team is not a wider grant). */
function canonicalGrants(grants: RequestedGrants): unknown {
  return {
    autonomy: grants.autonomy,
    agents: byKey(grants.agents, (agent) => agent.id).map((agent) => ({
      id: agent.id,
      role: agent.role,
      lead: agent.lead,
      executive: agent.executive,
      tools: sorted(agent.tools),
      externalTools: sorted(agent.externalTools),
      budget: { tokens: agent.budget.tokens ?? null, usd: agent.budget.usd ?? null, steps: agent.budget.steps ?? null },
    })),
    externalActions: byKey(grants.externalActions, (action) => action.tool).map((action) => ({
      tool: action.tool,
      agents: sorted(action.agents),
      effect: action.effect,
    })),
    alwaysApprove: sorted(grants.alwaysApprove),
    sources: byKey(grants.sources, (source) => source.id).map((source) => ({ id: source.id, connector: source.connector, enabled: source.enabled, fixture: source.fixture })),
    networkSources: sorted(grants.networkSources ?? []),
    ceiling: {
      usdPerDay: grants.ceiling.usdPerDay ?? null,
      usdPerMonth: grants.ceiling.usdPerMonth ?? null,
      agentsUsd: grants.ceiling.agentsUsd ?? null,
      agentsTokens: grants.ceiling.agentsTokens ?? null,
    },
  };
}

/** FNV-1a, 32 bit, from a seed. Not a security hash: the stamp detects a CHANGED grant set, it does not authenticate one. */
function fnv1a(text: string, seed: number): number {
  let hash = seed >>> 0;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

const hex8 = (value: number): string => value.toString(16).padStart(8, "0");

/** A stable 16-hex stamp of a grant set: equal sets (in any order, under any name) share it, any wider or different set does not. */
export function grantFingerprint(grants: RequestedGrants): string {
  const text = JSON.stringify(canonicalGrants(grants));
  return `${hex8(fnv1a(text, 0x811c9dc5))}${hex8(fnv1a(text, 0x9747b28c))}`;
}

/** True when `approval` still carries the stamp of the grants it holds (a stored approval whose set was edited, or stamped by another version, is not intact). */
export function approvalIntact(approval: Pick<GrantApproval, "fingerprint" | "grants">): boolean {
  return approval.fingerprint === grantFingerprint(approval.grants);
}

/** A cap is exceeded when the approved set capped it and the request raises it or lifts it. No approved cap: nothing to exceed. */
const exceedsCap = (approved: number | undefined, requested: number | undefined): boolean =>
  approved !== undefined && (requested === undefined || requested > approved);

/**
 * What `requested` asks for BEYOND `approved`, one short line each — empty when it is within the approved set. Narrowing is
 * never beyond: fewer agents, fewer tools, lower caps, a stricter autonomy all stay within.
 */
export function grantsOutsideApproval(approved: RequestedGrants, requested: RequestedGrants): string[] {
  const outside: string[] = [];

  if (AUTONOMY_RANK[requested.autonomy] > AUTONOMY_RANK[approved.autonomy]) {
    outside.push(`autonomy ${requested.autonomy} is wider than the approved ${approved.autonomy}`);
  }

  const approvedAgents = new Map<string, AgentGrant>(approved.agents.map((agent) => [agent.id, agent]));
  for (const agent of requested.agents) {
    const granted = approvedAgents.get(agent.id);
    if (!granted) {
      outside.push(`agent ${agent.id} is not approved`);
      continue;
    }
    const tools = new Set(granted.tools);
    for (const tool of agent.tools) if (!tools.has(tool)) outside.push(`agent ${agent.id}: tool ${tool} is not approved`);
    if (agent.executive && !granted.executive) outside.push(`agent ${agent.id} is now an executive`);
    if (agent.lead && !granted.lead) outside.push(`agent ${agent.id} is now a lead`);
    for (const cap of ["tokens", "usd", "steps"] as const) {
      if (exceedsCap(granted.budget[cap], agent.budget[cap])) outside.push(`agent ${agent.id}: ${cap} budget is above the approved one`);
    }
  }

  const approvedActions = new Map<string, ExternalActionGrant>(approved.externalActions.map((action) => [action.tool, action]));
  for (const action of requested.externalActions) {
    const granted = approvedActions.get(action.tool);
    if (!granted) {
      outside.push(`external action ${action.tool} is not approved`);
      continue;
    }
    const agents = new Set(granted.agents);
    for (const agent of action.agents) if (!agents.has(agent)) outside.push(`external action ${action.tool} is now open to agent ${agent}`);
    if (EFFECT_RANK[action.effect] > EFFECT_RANK[granted.effect]) outside.push(`external action ${action.tool} is now ${action.effect}, was ${granted.effect}`);
  }

  // A tool that always waits for a person may not lose that wait.
  const requestedAlways = new Set(requested.alwaysApprove);
  for (const tool of approved.alwaysApprove) if (!requestedAlways.has(tool)) outside.push(`${tool} no longer always waits for approval`);

  const approvedSources = new Map<string, SourceGrant>(approved.sources.map((source) => [source.id, source]));
  for (const source of requested.sources) {
    if (!source.enabled) continue;
    const granted = approvedSources.get(source.id);
    if (!granted || !granted.enabled || granted.connector !== source.connector) outside.push(`source ${source.id} (${source.connector}) is not approved`);
  }
  const approvedNetwork = new Set(approved.networkSources ?? []);
  for (const id of requested.networkSources ?? []) if (!approvedNetwork.has(id)) outside.push(`network source ${id} is not approved`);

  for (const cap of ["usdPerDay", "usdPerMonth", "agentsUsd", "agentsTokens"] as const) {
    if (exceedsCap(approved.ceiling[cap], requested.ceiling[cap])) outside.push(`the ${cap} ceiling is above the approved one`);
  }

  return outside;
}

export type ApprovalCoverage = { ok: true } | { ok: false; reasons: string[] };

/** Whether an approval covers a run's grants: intact, and everything the run asks for is within it. */
export function approvalCovers(approval: Pick<GrantApproval, "fingerprint" | "grants">, requested: RequestedGrants): ApprovalCoverage {
  if (!approvalIntact(approval)) return { ok: false, reasons: ["the stored approval does not match its own fingerprint"] };
  const reasons = grantsOutsideApproval(approval.grants, requested);
  return reasons.length === 0 ? { ok: true } : { ok: false, reasons };
}

/** The sentence a run reports when it is not covered: the fixed prefix, then the first reasons. */
export function needsReapprovalDetail(reasons: readonly string[]): string {
  const shown = reasons.slice(0, 3).join("; ");
  const more = reasons.length > 3 ? `; and ${reasons.length - 3} more` : "";
  return `${GRANTS_NEEDS_REAPPROVAL_MESSAGE}: ${shown}${more}`;
}

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every((entry) => typeof entry === "string");
const isCap = (value: unknown): value is number | undefined => value === undefined || (typeof value === "number" && Number.isFinite(value) && value >= 0);

/** A cap object whose present fields are all finite, non-negative numbers; unknown keys are dropped. */
function readCaps<K extends string>(value: unknown, keys: readonly K[]): Partial<Record<K, number>> | null {
  if (!isRecord(value)) return null;
  const caps: Partial<Record<K, number>> = {};
  for (const key of keys) {
    const entry = value[key];
    if (!isCap(entry)) return null;
    if (entry !== undefined) caps[key] = entry;
  }
  return caps;
}

/**
 * A grant set that arrived as untrusted JSON (the schedule save), read into the exact shape or `null`. Strict about what it
 * keeps: only the fields of {@link RequestedGrants}, so a stored approval is never larger than the type says.
 */
export function parseRequestedGrants(raw: unknown): RequestedGrants | null {
  if (!isRecord(raw) || typeof raw.name !== "string") return null;
  if (raw.autonomy !== "advisory" && raw.autonomy !== "supervised" && raw.autonomy !== "autonomous") return null;
  if (!Array.isArray(raw.agents) || !Array.isArray(raw.externalActions) || !Array.isArray(raw.sources) || !isStrings(raw.alwaysApprove)) return null;
  if (raw.networkSources !== undefined && !isStrings(raw.networkSources)) return null;

  const agents: AgentGrant[] = [];
  for (const entry of raw.agents) {
    if (!isRecord(entry) || typeof entry.id !== "string" || typeof entry.role !== "string") return null;
    if (typeof entry.lead !== "boolean" || typeof entry.executive !== "boolean" || !isStrings(entry.tools) || !isStrings(entry.externalTools)) return null;
    const budget = readCaps(entry.budget, ["tokens", "usd", "steps"] as const);
    if (!budget) return null;
    agents.push({ id: entry.id, role: entry.role, lead: entry.lead, executive: entry.executive, tools: [...entry.tools], externalTools: [...entry.externalTools], budget });
  }

  const externalActions: ExternalActionGrant[] = [];
  for (const entry of raw.externalActions) {
    if (!isRecord(entry) || typeof entry.tool !== "string" || !isStrings(entry.agents)) return null;
    if (entry.effect !== "blocked" && entry.effect !== "approval" && entry.effect !== "allowed") return null;
    externalActions.push({ tool: entry.tool, agents: [...entry.agents], simulated: true, effect: entry.effect });
  }

  const sources: SourceGrant[] = [];
  for (const entry of raw.sources) {
    if (!isRecord(entry) || typeof entry.id !== "string" || typeof entry.connector !== "string") return null;
    if (typeof entry.enabled !== "boolean" || typeof entry.fixture !== "boolean") return null;
    sources.push({ id: entry.id, connector: entry.connector, enabled: entry.enabled, fixture: entry.fixture });
  }

  const ceiling = readCaps(raw.ceiling, ["usdPerDay", "usdPerMonth", "agentsUsd", "agentsTokens"] as const);
  if (!ceiling) return null;

  return {
    name: raw.name,
    autonomy: raw.autonomy,
    agents,
    externalActions,
    alwaysApprove: [...raw.alwaysApprove],
    sources,
    ...(raw.networkSources ? { networkSources: [...(raw.networkSources as string[])] } : {}),
    ceiling,
  };
}

/** A stored approval read back defensively (it is a jsonb column): the exact shape, or null. Integrity is {@link approvalIntact}'s question. */
export function parseGrantApproval(raw: unknown): GrantApproval | null {
  if (!isRecord(raw) || typeof raw.fingerprint !== "string" || typeof raw.approvedBy !== "string" || typeof raw.approvedAt !== "string") return null;
  const grants = parseRequestedGrants(raw.grants);
  return grants ? { fingerprint: raw.fingerprint, grants, approvedBy: raw.approvedBy, approvedAt: raw.approvedAt } : null;
}

/** Take an approval of `grants` now. */
export function approveGrants(grants: RequestedGrants, approvedBy: string, now: Date): GrantApproval {
  return { fingerprint: grantFingerprint(grants), grants, approvedBy, approvedAt: now.toISOString() };
}

/** What an unattended run reads of the review's gate (structural: `GrantGate` satisfies it). */
export interface ApprovableGate {
  readonly grants: RequestedGrants;
  accept(): void;
  decline(): void;
  activated(): Promise<boolean>;
}

/** How an unattended run settled a pending review. */
export type UnattendedReview =
  | { status: "accepted" }
  /** Accepted, but the host could not activate the workforce. */
  | { status: "activation-failed" }
  /** Not accepted: no approval, or the run asks for more than it covers. The gate is declined, so nothing runs and nothing hangs. */
  | { status: "refused"; detail: string };

/**
 * THE unattended accept: with an approval that covers what the gate asks, accept it and wait for the activation; otherwise
 * decline (nothing ever runs) and say why. Every host that runs without a person (the cloud container's plugin, the
 * board's scheduled Play) goes through this one function.
 */
export async function reviewUnattended(gate: ApprovableGate, approval: Pick<GrantApproval, "fingerprint" | "grants"> | null | undefined): Promise<UnattendedReview> {
  if (!approval) {
    gate.decline();
    return { status: "refused", detail: GRANTS_NOT_APPROVED_MESSAGE };
  }
  const coverage = approvalCovers(approval, gate.grants);
  if (!coverage.ok) {
    gate.decline();
    return { status: "refused", detail: needsReapprovalDetail(coverage.reasons) };
  }
  gate.accept();
  return (await gate.activated()) ? { status: "accepted" } : { status: "activation-failed" };
}
