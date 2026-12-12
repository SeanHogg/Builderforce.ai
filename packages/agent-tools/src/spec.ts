/**
 * The compile primitive's intermediate representation: {@link AgentSpec} + the
 * single canonical lowering {@link lowerAgentSpec}.
 *
 * The platform has several "define a need → run an agent" front doors (a trained
 * Workforce model, a hand-drawn workflow, a persona, a plain-language ask). They
 * historically each assembled their own system prompt and exec params by ad-hoc
 * string concatenation, so persona/memory rendered differently depending on where
 * an agent ran. `AgentSpec` is the one shape every front door compiles *into*, and
 * `lowerAgentSpec` is the one function every surface lowers it *through* — so an
 * agent's identity, personality, and recalled memory render identically whether it
 * runs in the IDE, on-prem, on a durable cloud tick, or as a workflow node.
 *
 * Pure and dependency-free (no GPU, no I/O, no `Env`) so it runs in a Cloudflare
 * Worker, Node, and a VS Code extension alike — the same constraint as
 * {@link AgentEngine} and the psychometric compiler beside it. The modality compilers
 * (`compile()`) and surface deployers (`deploy()`) that produce and consume an
 * `AgentSpec` are layered on top in the `api`/`agent-runtime` packages; this file
 * owns only the IR and its lowering. The shipped compile
 * primitive is recorded in DONE.md (2026-10-25 docs-cleanup entry).
 */

import { gatePathCandidates } from "./gatePaths.js";
import { normalizeToolName } from "./toolAliases.js";
import { matchGlob } from "@builderforce/code/walk";
import { inScope } from "./workstreamScope.js";
import { classifyTool, classScopedDirective, sideEffectLabel, TOOL_SIDE_EFFECTS, type DeclaredToolEffect, type ToolSideEffect } from "./tool-side-effect.js";

/**
 * Execution levers an agent's persona/affect can set. Canonical shape shared
 * across surfaces; `agent-runtime`'s `PsychometricExecParams` is an alias of this,
 * so the trait/limbic compilers and this spec speak one type. Value unions mirror
 * the runtime's `ThinkLevel` / `ReasoningLevel`.
 */
export type AgentThinkLevel = "off" | "minimal" | "low" | "medium" | "high" | "xhigh";
export type AgentReasoningLevel = "off" | "on" | "stream";

const THINK_ORDER: readonly AgentThinkLevel[] = ["off", "minimal", "low", "medium", "high", "xhigh"];

/** The deeper of two think levels — the floor every compiler raises thinking to. */
export function maxThink(a: AgentThinkLevel | undefined, b: AgentThinkLevel): AgentThinkLevel {
  if (!a) return b;
  return THINK_ORDER.indexOf(a) >= THINK_ORDER.indexOf(b) ? a : b;
}

export interface AgentExecParams {
  thinkLevel?: AgentThinkLevel;
  reasoningLevel?: AgentReasoningLevel;
  /** Sampling temperature, expected clamped to [0.1, 1.0] by the compiler. */
  temperature?: number;
}

/**
 * Where an agent is allowed to run — the `deploy()` targets.
 *
 * `workspace` was called `ide` until the standalone IDE destination was folded
 * into the canvas. The TARGET is unchanged and still real — an agent that runs
 * against the in-browser workspace, relayed from the editor — but there is no IDE
 * route, no IDE surface and no `IDENew.tsx` any more, only a Builder object on a
 * board. A deploy target named after a destination that no longer exists sends a
 * reader looking for it, and this type is exported from a published package, so it
 * was the last place the retired name was visible outside the repo.
 *
 * Safe to rename without a migration: these values are compile/deploy-time only.
 * The persisted `ide_agents.runtime_surface` column is a DIFFERENT vocabulary
 * (`durable` / `container`) and is untouched.
 */
export type AgentSurface =
  | "workspace"
  | "desktop"
  | "cloud-durable"
  | "cloud-container"
  | "workflow-node";

export interface AgentSpecIdentity {
  name: string;
  title?: string;
  bio?: string;
  /** Free-form list or a pre-joined string; both lower identically. */
  skills?: string[] | string | null;
}

export interface AgentSpecModel {
  /** A base model id OR a `builderforce/workforce-<id>` trained-model ref. */
  ref: string | null;
  /** When true, the engine may route/seed rather than pin the model. */
  autoRoute?: boolean;
}

export interface AgentSpecPersona {
  /** Compiled persona/psychometric directives (system-prompt lines). */
  directives?: string[];
  /** Compiled execution levers — applied by the engine when present. */
  execParams?: AgentExecParams;
}

export interface AgentMemorySignal {
  step: number;
  signal: string;
}

export interface AgentSpecMemory {
  /** Grounded context recalled from the agent's knowledge (hybrid retrieval). */
  recalledContext?: string;
  /** Compact signal derived from a persistent SSM/Mamba memory snapshot. */
  stateSignal?: AgentMemorySignal;
}

/**
 * A governance gate compiled onto the spec (the `policy` modality). Because a gate
 * lives *on the spec* — not inside one front door — it reaches every surface for
 * free: a gate authored once applies in the IDE exactly as it does on a cloud tick
 * or a workflow node, because every surface lowers through {@link lowerAgentSpec}.
 *
 * - `inject-directive` — prepend a governing instruction to the system prompt
 *   (live on every surface today, via the lowering below).
 * - `require-approval` — the engine must pause for human approval before invoking
 *   `tool` (or any tool when `tool` is omitted). Evaluated by {@link evaluatePolicyGate}.
 * - `block` — the engine must refuse `tool` outright.
 */
export interface PolicyGate {
  id: string;
  /**
   * Set on a gate that was lowered from a class gate: the authored gate's id. A decision, an approval key and the UI name
   * the authored gate, so a run on an old host and the same run in the cloud line up.
   */
  baseGateId?: string;
  /** Tool this gate governs; omit (or `"*"`) to govern every tool call. */
  tool?: string;
  /**
   * Optional path globs / directory prefixes this gate is scoped to. A path-scoped
   * gate matches only when the tool call's path hits one of these (via the existing
   * {@link matchGlob} / {@link inScope} helpers — not a second matcher). Omit to
   * govern the tool regardless of path. Empty after coerce is treated as omitted.
   */
  paths?: string[];
  /**
   * Govern every tool of this side-effect class (`read` / `verify` / `mutate`),
   * classified by the ONE classifier in `tool-side-effect.ts`. A tool that is not
   * classified counts as `mutate` (fail closed), so a new or unknown tool is
   * caught by a `mutate` gate until someone classifies it. Combines with `tool`
   * and `paths`: every criterion that is set must match.
   */
  sideEffect?: ToolSideEffect;
  effect: "inject-directive" | "require-approval" | "block";
  /** The instruction injected (inject-directive) or the human-readable reason. */
  directive?: string;
  reason?: string;
}

export interface AgentSpecPolicy {
  gates: PolicyGate[];
}

/**
 * Defensively coerce an untrusted value (a parsed run payload, a dispatch frame)
 * into well-formed {@link PolicyGate}s — dropping anything without a string `id` and
 * a known `effect`. Shared so every surface that reads gates off the wire (the cloud
 * payload parser, the on-prem relay) validates them identically.
 */
function coerceGatePaths(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const paths = v.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((s) => s.trim());
  return paths.length ? paths : undefined;
}

export function coercePolicyGates(raw: unknown): PolicyGate[] {
  if (!Array.isArray(raw)) return [];
  const out: PolicyGate[] = [];
  for (const g of raw) {
    if (!g || typeof g !== "object") continue;
    const { id, tool, effect, directive, reason, paths, sideEffect, baseGateId } = g as Record<string, unknown>;
    if (typeof id !== "string") continue;
    if (effect !== "inject-directive" && effect !== "require-approval" && effect !== "block") continue;
    const coercedPaths = coerceGatePaths(paths);
    out.push({
      id,
      effect,
      ...(typeof tool === "string" ? { tool } : {}),
      ...(typeof baseGateId === "string" && baseGateId ? { baseGateId } : {}),
      ...(coercedPaths ? { paths: coercedPaths } : {}),
      ...(TOOL_SIDE_EFFECTS.includes(sideEffect as ToolSideEffect) ? { sideEffect: sideEffect as ToolSideEffect } : {}),
      ...(typeof directive === "string" ? { directive } : {}),
      ...(typeof reason === "string" ? { reason } : {}),
    });
  }
  return out;
}

export { toolCallPaths } from "./gatePaths.js";

function pathHitsPattern(path: string, pattern: string): boolean {
  return matchGlob(path, pattern) || inScope(path, [pattern]);
}

function gateMatchesPath(g: PolicyGate, callPath?: string | readonly string[], workspaceRoot?: string): boolean {
  const patterns = g.paths;
  if (!patterns || patterns.length === 0) return true;
  // Every spelling of each path (`./x`, `a/../x`, backslashes, an absolute path by its tails): a scope is not stepped around by writing the path differently.
  const callPaths = (Array.isArray(callPath) ? callPath : callPath ? [callPath] : []).flatMap((p) => gatePathCandidates(p, workspaceRoot)).filter(Boolean);
  // Path-scoped but the seam did not pass a path: do not match. Existing call
  // sites that only pass toolName keep today's tool-only behaviour.
  if (callPaths.length === 0) return false;
  return callPaths.some((p) => patterns.some((pat) => pathHitsPattern(p, pat)));
}

/**
 * The canonical agent intermediate representation. Every modality compiles *into*
 * this; every surface deploys *from* it. Only the prompt-bearing fields are
 * consumed by {@link lowerAgentSpec}; `steps`/`surfaces` are carried for the
 * `deploy()` layer (which dispatches per surface) and are intentionally not part
 * of the system-prompt lowering.
 */
export interface AgentSpec {
  id?: string;
  identity: AgentSpecIdentity;
  model?: AgentSpecModel;
  persona?: AgentSpecPersona;
  memory?: AgentSpecMemory;
  /**
   * The agent's standing briefs, in order: its own instructions (a manifest agent's
   * instructions body, a canvas card's direction), then the context its host adds
   * (a workforce's organisation brief, the line naming its tools). Rendered after the
   * personality, so who the agent is comes before what it is told to do. Empty and
   * blank entries are dropped.
   */
  briefs?: readonly (string | undefined)[];
  /** Governance gates that apply on every surface the spec deploys to. */
  policy?: AgentSpecPolicy;
  /** Ordered steps when the need is a process/workflow (CompiledStep-shaped). */
  steps?: readonly unknown[];
  /** Surfaces this spec may deploy to. */
  surfaces?: readonly AgentSurface[];
}

/** A raw persistent SSM/Mamba state snapshot, as stored on a published agent. */
export interface AgentMemoryState {
  step?: number;
  data?: number[];
}

/**
 * Derive the compact memory signal from a raw persistent-state snapshot. Returns
 * `undefined` for a snapshot that carries neither a step nor a data vector, so a
 * stateless agent renders no memory line. Shared so every surface summarises a
 * persistent state the same way (replaces per-call inline slicing).
 */
export function agentMemorySignal(state: unknown): AgentMemorySignal | undefined {
  if (!state || typeof state !== "object") return undefined;
  const snap = state as AgentMemoryState;
  const hasStep = typeof snap.step === "number";
  const hasData = Array.isArray(snap.data);
  if (!hasStep && !hasData) return undefined;
  const signal = hasData
    ? snap.data!.slice(0, 4).map((v) => v.toFixed(3)).join(",")
    : "";
  return { step: snap.step ?? 0, signal };
}

/** The result of lowering a spec: what an engine needs to make the call. */
export interface LoweredAgent {
  /** Assembled persona + memory system prompt. */
  systemPrompt: string;
  /** Model id/ref to dispatch (passthrough of `spec.model.ref`). */
  model?: string;
  /** Execution levers to apply (empty object when the persona sets none). */
  execParams: AgentExecParams;
}

function joinSkills(skills: AgentSpecIdentity["skills"]): string {
  if (Array.isArray(skills)) return skills.filter(Boolean).join(", ");
  return skills ?? "";
}

/** The single header for the persona/personality bullet block — shared by both persona renderers. */
export const PERSONA_BLOCK_HEADER = "Personality (execute under these traits):";

/**
 * Render `header` followed by `- `-prefixed bullet lines — the one system-prompt
 * sub-block shape shared by the persona, affect, and governance renderers, so they
 * cannot drift. Caller pre-filters `items`.
 */
export function bulletBlock(header: string, items: readonly string[]): string {
  return [header, ...items.map((x) => `- ${x}`)].join("\n");
}

/** Render one {@link PolicyGate} as a binding system-prompt line. */
function policyGateDirective(g: PolicyGate): string {
  const effectLabel = g.sideEffect ? sideEffectLabel(g.sideEffect) : "";
  const anyTool = g.sideEffect ? `any ${effectLabel} tool` : "any tool";
  const scope = !g.tool || g.tool === "*" ? anyTool : `the \`${g.tool}\` tool${g.sideEffect ? ` when it is a ${effectLabel} tool` : ""}`;
  const pathScope = g.paths?.length ? ` on ${g.paths.map((p) => `\`${p}\``).join(", ")}` : "";
  switch (g.effect) {
    case "inject-directive":
      return classScopedDirective((g.directive ?? "").trim(), g.sideEffect);
    case "require-approval":
      return `Before using ${scope}${pathScope}, pause and request explicit human approval${g.reason ? ` (${g.reason})` : ""}.`;
    case "block":
      return `Never use ${scope}${pathScope}${g.reason ? ` — ${g.reason}` : ""}. Refuse and explain instead.`;
  }
}

/**
 * Render governance gates as binding system-prompt lines (the "Governance" block).
 * Shared so every surface that injects gates into a prompt — the canonical
 * {@link lowerAgentSpec} AND the one agent (`agent-run`'s opening rows, which render a run's gates) —
 * renders them identically. Returns '' when there are no gates.
 */
export function renderPolicyDirectives(gates: readonly PolicyGate[] | undefined): string {
  const lines = (gates ?? []).map(policyGateDirective).filter(Boolean);
  if (lines.length === 0) return "";
  return bulletBlock("Governance (these gates are binding):", lines);
}

/** The decision a policy evaluation yields at the engine's tool-call seam. */
export type PolicyDecision =
  | { action: "allow" }
  | { action: "require-approval"; gateId: string; reason: string }
  | { action: "block"; gateId: string; reason: string };

/**
 * Hard-enforce the policy gates for a pending tool call. Pure and surface-agnostic
 * so every engine (cloud tick, on-prem loop, workflow node) enforces governance the
 * same way: call this before invoking a tool and honour the decision. `block` wins
 * over `require-approval` when both match. Gates with no `tool` (or `"*"`) match all
 * tools; gates with `paths` additionally require the call path to hit a configured
 * glob or directory prefix; gates with `sideEffect` additionally require the tool's
 * classification (unclassified ⇒ `mutate`, fail closed) to equal it. Pass `path` from {@link toolCallPaths} when the seam
 * has args — omitting it leaves path-scoped gates unmatched (existing call sites
 * keep tool-only behaviour). Tool names match case-insensitively. `workspaceRoot`, when
 * the seam knows it, lets an absolute path inside it be judged by its workspace-relative form.
 */
export function evaluatePolicyGate(
  gates: readonly PolicyGate[] | undefined,
  toolName: string,
  path?: string | readonly string[],
  workspaceRoot?: string,
  /** The host's own `mutates` flag for a tool the catalog does not know; the catalog classification wins. */
  declared?: DeclaredToolEffect,
): PolicyDecision {
  const called = normalizeToolName(toolName);
  const matches = (gates ?? []).filter(
    (g) =>
      (!g.tool || g.tool === "*" || normalizeToolName(g.tool) === called) &&
      (!g.sideEffect || classifyTool(called, declared) === g.sideEffect) &&
      gateMatchesPath(g, path, workspaceRoot),
  );
  const blocked = matches.find((g) => g.effect === "block");
  if (blocked) return { action: "block", gateId: blocked.baseGateId ?? blocked.id, reason: blocked.reason ?? "blocked by policy" };
  const approval = matches.find((g) => g.effect === "require-approval");
  if (approval) {
    return { action: "require-approval", gateId: approval.baseGateId ?? approval.id, reason: approval.reason ?? "approval required by policy" };
  }
  return { action: "allow" };
}

/**
 * The recalled-memory block — how an agent's recalled knowledge is rendered, wherever it
 * rides: in the lowered system prompt here, or (the gateway's workforce models) on the
 * latest user message, so a per-request recall never changes the cached system prefix.
 * '' when there is nothing recalled.
 */
export function recalledKnowledgeBlock(recalledContext: string | undefined): string {
  const recalled = recalledContext?.trim();
  return recalled ? `Relevant knowledge (recalled from this agent's memory):\n${recalled}` : "";
}

/**
 * THE canonical lowering: an {@link AgentSpec} → system prompt + model + exec
 * params. Every surface lowers through this so identity, personality, and recalled
 * memory render identically wherever the agent runs. Pure and deterministic, so it
 * is unit-testable and safe in a Worker, Node, and a VS Code extension.
 */
export function lowerAgentSpec(spec: AgentSpec): LoweredAgent {
  const id = spec.identity;
  const sections: string[] = [];

  // --- Identity ----------------------------------------------------------
  const header = `You are ${id.name}${id.title ? `, ${id.title}` : ""}.${id.bio ? ` ${id.bio}` : ""}`;
  const skills = joinSkills(id.skills);
  sections.push(skills ? `${header}\n\nSkills: ${skills}` : header);

  // --- Persona directives ------------------------------------------------
  const directives = spec.persona?.directives?.filter(Boolean) ?? [];
  if (directives.length > 0) {
    sections.push(bulletBlock(PERSONA_BLOCK_HEADER, directives));
  }

  // --- Standing briefs (instructions, then host context) -----------------
  for (const brief of spec.briefs ?? []) {
    const text = brief?.trim();
    if (text) sections.push(text);
  }

  // --- Recalled memory ---------------------------------------------------
  const recalled = recalledKnowledgeBlock(spec.memory?.recalledContext);
  if (recalled) sections.push(recalled);
  const sig = spec.memory?.stateSignal;
  if (sig) {
    sections.push(`[Memory: step=${sig.step} signal=${sig.signal} context="persistent agent state"]`);
  }

  // --- Governance gates --------------------------------------------------
  // Rendered into the prompt so policy reaches EVERY surface identically; hard
  // pause/refusal enforcement is `evaluatePolicyGate` at the engine's tool seam.
  const governance = renderPolicyDirectives(spec.policy?.gates);
  if (governance) sections.push(governance);

  return {
    systemPrompt: sections.join("\n\n"),
    model: spec.model?.ref ?? undefined,
    execParams: spec.persona?.execParams ?? {},
  };
}
