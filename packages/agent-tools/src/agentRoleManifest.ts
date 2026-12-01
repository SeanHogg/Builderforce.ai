/**
 * Agent role manifests — a declarative, versioned grant for one delegated agent: which
 * call-purpose {@link ModelRole} it runs as, which tools and models it may use, and its
 * resource ceilings. A child's grant is checked against its parent's and REFUSED when it
 * asks for more; it is never silently narrowed.
 *
 * Pure: no host globals, so the cloud Worker and the on-prem runtime read ONE rule.
 */

import { isModelRole, MODEL_ROLES, type ModelRole } from "./modelRoles.js";

export const AGENT_ROLE_MANIFEST_VERSIONS = [1] as const;

export interface AgentResourceLimits {
  maxTurns?: number;
  maxCostUsd?: number;
  maxChildren?: number;
  maxDepth?: number;
}

export const AGENT_REASONING_LEVELS = ["low", "medium", "high"] as const;
type ReasoningLevel = (typeof AGENT_REASONING_LEVELS)[number];

export interface AgentRoleManifestV1 {
  manifestVersion: 1;
  id: string;
  role: ModelRole;
  model?: { id?: string; reasoning?: ReasoningLevel; fallback?: string[] };
  tools: string[];
  resources: AgentResourceLimits;
}

export interface ParentGrantPolicy {
  tools: ReadonlySet<string>;
  resources: AgentResourceLimits;
  depth: number;
}

export type ManifestErrorCode = "invalid_shape" | "unknown_version" | "invalid_role" | "unknown_tool" | "grant_exceeds_parent";

export interface ManifestError {
  code: ManifestErrorCode;
  path: string;
  message: string;
}

export type ManifestLoadResult = { ok: true; manifest: AgentRoleManifestV1 } | { ok: false; errors: ManifestError[] };

export type InvocationRefusal = {
  code: "role_mismatch" | "tool_not_granted" | "model_not_allowed" | "resource_exceeded";
  message: string;
};

/** Count limits are whole numbers; cost is any finite non-negative amount. */
const RESOURCE_LIMIT_KEYS: readonly (keyof AgentResourceLimits)[] = ["maxTurns", "maxCostUsd", "maxChildren", "maxDepth"];
const INTEGER_LIMIT_KEYS: ReadonlySet<keyof AgentResourceLimits> = new Set(["maxTurns", "maxChildren", "maxDepth"]);

const PATH_VERSION = "manifestVersion";
const PATH_ID = "id";
const PATH_ROLE = "role";
const PATH_MODEL = "model";
const PATH_TOOLS = "tools";
const PATH_RESOURCES = "resources";
const PATH_MAX_DEPTH = `${PATH_RESOURCES}.maxDepth`;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === "string");
}

function isKnownVersion(value: unknown): value is AgentRoleManifestV1["manifestVersion"] {
  return (AGENT_ROLE_MANIFEST_VERSIONS as readonly unknown[]).includes(value);
}

function isReasoningLevel(value: unknown): value is ReasoningLevel {
  return (AGENT_REASONING_LEVELS as readonly unknown[]).includes(value);
}

function readModel(raw: unknown, errors: ManifestError[]): AgentRoleManifestV1["model"] {
  if (raw === undefined) return undefined;
  if (!isRecord(raw)) {
    errors.push({ code: "invalid_shape", path: PATH_MODEL, message: "model must be an object" });
    return undefined;
  }
  const model: NonNullable<AgentRoleManifestV1["model"]> = {};
  if (raw.id !== undefined) {
    if (typeof raw.id === "string" && raw.id.length > 0) model.id = raw.id;
    else errors.push({ code: "invalid_shape", path: `${PATH_MODEL}.id`, message: "model.id must be a non-empty string" });
  }
  if (raw.reasoning !== undefined) {
    if (isReasoningLevel(raw.reasoning)) model.reasoning = raw.reasoning;
    else errors.push({ code: "invalid_shape", path: `${PATH_MODEL}.reasoning`, message: `model.reasoning must be one of ${AGENT_REASONING_LEVELS.join(" | ")}` });
  }
  if (raw.fallback !== undefined) {
    if (isStringArray(raw.fallback)) model.fallback = [...new Set(raw.fallback)];
    else errors.push({ code: "invalid_shape", path: `${PATH_MODEL}.fallback`, message: "model.fallback must be an array of strings" });
  }
  return model;
}

function readTools(raw: unknown, ctx: { knownTools: ReadonlySet<string>; parent: ParentGrantPolicy }, errors: ManifestError[]): string[] {
  if (!isStringArray(raw)) {
    errors.push({ code: "invalid_shape", path: PATH_TOOLS, message: "tools must be an array of strings" });
    return [];
  }
  const tools = [...new Set(raw)];
  tools.forEach((tool, i) => {
    const path = `${PATH_TOOLS}[${i}]`;
    if (!ctx.knownTools.has(tool)) errors.push({ code: "unknown_tool", path, message: `unknown tool "${tool}"` });
    else if (!ctx.parent.tools.has(tool)) errors.push({ code: "grant_exceeds_parent", path, message: `tool "${tool}" is not granted to the parent` });
  });
  return tools;
}

function readResources(raw: unknown, parent: ParentGrantPolicy, errors: ManifestError[]): AgentResourceLimits {
  if (raw !== undefined && !isRecord(raw)) {
    errors.push({ code: "invalid_shape", path: PATH_RESOURCES, message: "resources must be an object" });
    return {};
  }
  const source: Record<string, unknown> = isRecord(raw) ? raw : {};
  const resources: AgentResourceLimits = {};
  for (const key of RESOURCE_LIMIT_KEYS) {
    const path = `${PATH_RESOURCES}.${key}`;
    const value = source[key];
    const ceiling = parent.resources[key];
    if (value === undefined) {
      if (ceiling !== undefined) resources[key] = ceiling;
      continue;
    }
    const integer = INTEGER_LIMIT_KEYS.has(key);
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || (integer && !Number.isInteger(value))) {
      errors.push({ code: "invalid_shape", path, message: `${key} must be a finite, non-negative ${integer ? "integer" : "number"}` });
      continue;
    }
    if (ceiling !== undefined && value > ceiling) {
      errors.push({ code: "grant_exceeds_parent", path, message: `${key} ${value} exceeds the parent's ${ceiling}` });
      continue;
    }
    resources[key] = value;
  }
  const parentMaxDepth = parent.resources.maxDepth;
  if (parentMaxDepth !== undefined && parent.depth + 1 > parentMaxDepth) {
    errors.push({ code: "grant_exceeds_parent", path: PATH_MAX_DEPTH, message: `a child at depth ${parent.depth + 1} exceeds the parent's maxDepth ${parentMaxDepth}` });
  }
  return resources;
}

export function loadAgentRoleManifest(raw: unknown, ctx: { knownTools: ReadonlySet<string>; parent: ParentGrantPolicy }): ManifestLoadResult {
  if (!isRecord(raw)) {
    return { ok: false, errors: [{ code: "invalid_shape", path: "", message: "manifest must be an object" }] };
  }
  const errors: ManifestError[] = [];

  if (!isKnownVersion(raw.manifestVersion)) {
    errors.push({ code: "unknown_version", path: PATH_VERSION, message: `manifestVersion must be one of ${AGENT_ROLE_MANIFEST_VERSIONS.join(", ")}` });
  }
  if (typeof raw.id !== "string" || raw.id.length === 0) {
    errors.push({ code: "invalid_shape", path: PATH_ID, message: "id must be a non-empty string" });
  }
  if (!isModelRole(raw.role)) {
    errors.push({ code: "invalid_role", path: PATH_ROLE, message: `role must be one of ${MODEL_ROLES.join(" | ")}` });
  }
  const model = readModel(raw.model, errors);
  const tools = readTools(raw.tools, ctx, errors);
  const resources = readResources(raw.resources, ctx.parent, errors);

  if (errors.length > 0) return { ok: false, errors };
  const manifest: AgentRoleManifestV1 = {
    manifestVersion: 1,
    id: raw.id as string,
    role: raw.role as ModelRole,
    tools,
    resources,
  };
  if (model) manifest.model = model;
  return { ok: true, manifest };
}

export function checkInvocation(
  m: AgentRoleManifestV1,
  req: { role: ModelRole; tool?: string; modelId?: string; usage?: AgentResourceLimits },
): InvocationRefusal | null {
  if (req.role !== m.role) {
    return { code: "role_mismatch", message: `manifest "${m.id}" runs as ${m.role}, not ${req.role}` };
  }
  if (req.tool !== undefined && !m.tools.includes(req.tool)) {
    return { code: "tool_not_granted", message: `tool "${req.tool}" is not granted to "${m.id}"` };
  }
  if (req.modelId !== undefined && m.model) {
    const allowed = [...(m.model.id !== undefined ? [m.model.id] : []), ...(m.model.fallback ?? [])];
    if (allowed.length > 0 && !allowed.includes(req.modelId)) {
      return { code: "model_not_allowed", message: `model "${req.modelId}" is not one of ${allowed.join(", ")}` };
    }
  }
  if (req.usage) {
    for (const key of RESOURCE_LIMIT_KEYS) {
      const used = req.usage[key];
      const limit = m.resources[key];
      if (used !== undefined && limit !== undefined && used > limit) {
        return { code: "resource_exceeded", message: `${key} ${used} exceeds the limit ${limit}` };
      }
    }
  }
  return null;
}
