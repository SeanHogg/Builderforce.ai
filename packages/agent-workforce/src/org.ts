/**
 * The organisation a manifest declares: its agents (`agents`), how they are organised and governed
 * (`capabilities.workforce`) and what they watch (`capabilities.intelligence`), read into one plain model.
 *
 * The manifest's owner is the webcontainers runtime (core `capabilities/workforce.ts`, `capabilities/intelligence.ts`),
 * which validates it before a host ever runs it — the launcher plans a launch only from a valid manifest. This package is
 * source-only and declares no install, so it mirrors the shapes structurally (as `@builderforce/agent-env` does) and reads
 * them loosely: a field of the wrong shape is skipped, never trusted. The defaults are core's: autonomy `supervised`,
 * world preview `auto`, and a source's usage kept 30 days, never commercial, never for training.
 */
import type { ManifestAgentTrigger } from "@builderforce/creation-canvas-contract";

export type AutonomyMode = "advisory" | "supervised" | "autonomous";
export type WorldPreview = "auto" | "agents" | "app";

/** What starts an agent: by hand, on a cron, on a service event, or on a workforce event — core `AgentTrigger`, through the contract's one in-repo copy. */
export type AgentTrigger = ManifestAgentTrigger;

export interface WorkforceAgent {
  id: string;
  role: string;
  /** Project-relative path to the agent's brief. */
  instructions?: string;
  tools: string[];
  /** Default: `[{ manual: true }]`. */
  triggers: AgentTrigger[];
  budget?: { tokens?: number; usd?: number; steps?: number };
  memory?: string;
  department?: string;
  /** Leads its department. */
  lead: boolean;
  /** The organisation's executive (supervisor of every lead). */
  executive: boolean;
}

export interface WorkforceDepartment {
  id: string;
  label: string;
  lead?: string;
  agents: string[];
  /** The department's own spend caps, beside the workforce's (USD, UTC day and month). */
  budget?: { usdPerDay?: number; usdPerMonth?: number };
}

export interface WorkforceObjective {
  id: string;
  description: string;
  metric?: string;
  target?: number;
  period?: string;
}

export interface SourceUsage {
  store: boolean;
  retentionDays: number;
  commercial: boolean;
  train: boolean;
}

export interface WorkforceSource {
  id: string;
  connector: string;
  params: Record<string, unknown>;
  schedule?: string;
  enabled: boolean;
  usage: SourceUsage;
}

export interface WorkforceOrg {
  name: string;
  autonomy: AutonomyMode;
  agents: WorkforceAgent[];
  departments: WorkforceDepartment[];
  executive?: string;
  /** Tool keys that always need a person's approval. */
  approvals: string[];
  objectives: WorkforceObjective[];
  budget: { usdPerDay?: number; usdPerMonth?: number };
  sources: WorkforceSource[];
  packs: string[];
  preview: WorldPreview;
}

/** The manifest fields this reads; the runtime's `AppManifest` is assignable to it. */
export interface WorkforceManifest {
  name?: string;
  agents?: Record<string, unknown>;
  capabilities?: Record<string, unknown>;
}

export const DEFAULT_AUTONOMY: AutonomyMode = "supervised";
export const SOURCE_USAGE_DEFAULTS: Readonly<SourceUsage> = Object.freeze({ store: true, retentionDays: 30, commercial: false, train: false });

const AUTONOMY_MODES: readonly AutonomyMode[] = ["advisory", "supervised", "autonomous"];
const WORLD_PREVIEWS: readonly WorldPreview[] = ["auto", "agents", "app"];

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown): string | undefined => (typeof value === "string" && value.trim() ? value.trim() : undefined);
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : []);
const positive = (value: unknown): number | undefined => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined);
const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(value as T) ? (value as T) : fallback);

function triggersOf(value: unknown): AgentTrigger[] {
  if (!Array.isArray(value)) return [{ manual: true }];
  const read = value.flatMap((trigger): AgentTrigger[] => {
    if (!isRecord(trigger)) return [];
    if (trigger.manual === true) return [{ manual: true }];
    if (text(trigger.cron)) return [{ cron: text(trigger.cron)!, ...(text(trigger.timezone) ? { timezone: text(trigger.timezone)! } : {}) }];
    if (text(trigger.service) && text(trigger.event)) return [{ service: text(trigger.service)!, event: text(trigger.event)! }];
    if (text(trigger.event)) return [{ event: text(trigger.event)! }];
    return [];
  });
  return read.length > 0 ? read : [{ manual: true }];
}

function budgetOf(value: unknown): WorkforceAgent["budget"] {
  if (!isRecord(value)) return undefined;
  const budget = { tokens: positive(value.tokens), usd: positive(value.usd), steps: positive(value.steps) };
  const set = Object.fromEntries(Object.entries(budget).filter(([, entry]) => entry !== undefined));
  return Object.keys(set).length > 0 ? set : undefined;
}

/** A `{ usdPerDay?, usdPerMonth? }` budget (the workforce's and a department's share the shape): positive numbers only; absent when neither is set. */
function usdBudgetOf(value: unknown): { usdPerDay?: number; usdPerMonth?: number } | undefined {
  if (!isRecord(value)) return undefined;
  const perDay = positive(value.usdPerDay);
  const perMonth = positive(value.usdPerMonth);
  if (perDay === undefined && perMonth === undefined) return undefined;
  return { ...(perDay !== undefined ? { usdPerDay: perDay } : {}), ...(perMonth !== undefined ? { usdPerMonth: perMonth } : {}) };
}

function departmentsOf(config: Record<string, unknown>): WorkforceDepartment[] {
  if (!isRecord(config.departments)) return [];
  return Object.entries(config.departments).flatMap(([id, entry]) => {
    if (!isRecord(entry)) return [];
    const budget = usdBudgetOf(entry.budget);
    return [{ id, label: text(entry.label) ?? id, ...(text(entry.lead) ? { lead: text(entry.lead)! } : {}), agents: strings(entry.agents), ...(budget ? { budget } : {}) }];
  });
}

function sourcesOf(config: Record<string, unknown>): WorkforceSource[] {
  if (!isRecord(config.sources)) return [];
  return Object.entries(config.sources).flatMap(([id, entry]): WorkforceSource[] => {
    if (!isRecord(entry) || !text(entry.connector)) return [];
    const usage = isRecord(entry.usage) ? entry.usage : {};
    return [{
      id,
      connector: text(entry.connector)!,
      params: isRecord(entry.params) ? { ...entry.params } : {},
      ...(text(entry.schedule) ? { schedule: text(entry.schedule)! } : {}),
      enabled: entry.enabled !== false,
      usage: {
        store: typeof usage.store === "boolean" ? usage.store : SOURCE_USAGE_DEFAULTS.store,
        retentionDays: positive(usage.retentionDays) ?? SOURCE_USAGE_DEFAULTS.retentionDays,
        commercial: usage.commercial === true,
        train: usage.train === true,
      },
    }];
  });
}

/** Whether the manifest declares any agent: the launcher's plugin shows the world only then. */
export function declaresAgents(manifest: WorkforceManifest): boolean {
  return isRecord(manifest.agents) && Object.values(manifest.agents).some(isRecord);
}

/** The manifest's organisation. A manifest without `capabilities.workforce` is one department-less team under `supervised`. */
export function readWorkforce(manifest: WorkforceManifest): WorkforceOrg {
  const capabilities = isRecord(manifest.capabilities) ? manifest.capabilities : {};
  const config = isRecord(capabilities.workforce) ? capabilities.workforce : {};
  const intelligence = isRecord(capabilities.intelligence) ? capabilities.intelligence : {};
  const departments = departmentsOf(config);
  const executive = text(config.executive);
  const departmentOf = new Map<string, WorkforceDepartment>();
  for (const department of departments) for (const id of department.agents) if (!departmentOf.has(id)) departmentOf.set(id, department);

  const declared = isRecord(manifest.agents) ? manifest.agents : {};
  const agents = Object.entries(declared).flatMap(([id, entry]): WorkforceAgent[] => {
    if (!isRecord(entry)) return [];
    const role = text(entry.role) ?? text(entry.workload);
    if (!role) return [];
    const department = departmentOf.get(id);
    return [{
      id,
      role,
      ...(text(entry.instructions) ? { instructions: text(entry.instructions)! } : {}),
      tools: strings(entry.tools),
      triggers: triggersOf(entry.triggers),
      ...(budgetOf(entry.budget) ? { budget: budgetOf(entry.budget)! } : {}),
      ...(text(entry.memory) ? { memory: text(entry.memory)! } : {}),
      ...(department ? { department: department.id } : {}),
      lead: department?.lead === id,
      executive: executive === id,
    }];
  });

  const objectives = isRecord(config.objectives)
    ? Object.entries(config.objectives).flatMap(([id, entry]): WorkforceObjective[] =>
        isRecord(entry) && text(entry.description)
          ? [{ id, description: text(entry.description)!, ...(text(entry.metric) ? { metric: text(entry.metric)! } : {}), ...(positive(entry.target) ? { target: positive(entry.target)! } : {}), ...(text(entry.period) ? { period: text(entry.period)! } : {}) }]
          : [],
      )
    : [];
  const world = isRecord(config.world) ? config.world : {};

  return {
    name: text(manifest.name) ?? "Workforce",
    autonomy: oneOf(config.autonomy, AUTONOMY_MODES, DEFAULT_AUTONOMY),
    agents,
    departments,
    ...(executive ? { executive } : {}),
    approvals: strings(config.approvals),
    objectives,
    budget: usdBudgetOf(config.budget) ?? {},
    sources: sourcesOf(intelligence),
    packs: strings(intelligence.packs),
    preview: oneOf(world.preview, WORLD_PREVIEWS, "auto"),
  };
}

/** Whether the world is the launch's first view: `agents` always, `app` never, `auto` when the application has no page. */
export function worldIsPrimary(org: Pick<WorkforceOrg, "preview">, hasPreview: boolean): boolean {
  return org.preview === "agents" || (org.preview === "auto" && !hasPreview);
}

/** The agents an event wakes: those with an `{ event }` trigger for it. */
export function subscribersOf(org: Pick<WorkforceOrg, "agents">, event: string): WorkforceAgent[] {
  return org.agents.filter((agent) => agent.triggers.some((trigger) => "event" in trigger && !("service" in trigger) && trigger.event === event));
}
