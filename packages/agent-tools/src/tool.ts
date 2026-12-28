/**
 * The unified tool contract. ONE shape, defined once, runnable on every surface.
 *
 * A {@link ToolDefinition} pairs an OpenAI-compatible function schema (what the
 * model sees) with a `requires` capability list (what surface can run it) and a
 * pure-ish `execute` that reaches the runtime ONLY through the injected
 * {@link ToolContext} — never through a Worker `Env`, `node:fs`, or a closure over
 * one runtime. That indirection is what lets the SAME definition run in the cloud
 * Worker, the cloud Container, and on-prem Node (Dependency Inversion: the tool
 * depends on the capability abstraction, the surface supplies the concretion).
 */

import type { Capability, CapabilityProvider } from "./capabilities.js";

/** An OpenAI-compatible function-tool schema (the wire format every provider in the
 *  gateway pool accepts). Kept structural rather than importing a vendor type so the
 *  shared package stays dependency-free. */
export interface ToolSchema {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: {
      type: "object";
      properties?: Record<string, unknown>;
      required?: string[];
    };
  };
}

/** What a tool handler receives. The capability provider is the surface; `signal`
 *  lets a tool cooperate with run cancellation; `emit` records a timeline event. */
export interface ToolContext {
  readonly caps: CapabilityProvider;
  readonly signal?: AbortSignal;
  /** Absolute path of the working tree, when the surface has one on a real
   *  filesystem (on-prem Node, the cloud Container). Runtime-agnostic tools never
   *  read this — they go through {@link CapabilityProvider}. It exists for
   *  surface-NATIVE tool definitions (e.g. the Node code-intelligence tools that
   *  shell out to `git`/`rg` against the checked-out repo) that are registered only
   *  on a filesystem-backed surface and would otherwise have no path to operate on. */
  readonly workspaceRoot?: string;
  /**
   * PRD 49 write scope. Absent means every write is allowed, so a surface that
   * has no methodology persona keeps today's behaviour. This package does not
   * import persona types: the surface passes the resolved scope entries.
   */
  readonly writeScope?: {
    scope?: ReadonlyArray<
      | { key: "root" }
      | { key: "logs" | "diagnostics" | "methodology"; sub?: string }
    >;
    paths: { root: string; methodology: string; logs: string; diagnostics: string };
    roleName: string;
  };
  /** Optional structured logging/telemetry sink (a no-op when unset). */
  readonly emit?: (event: { level?: "debug" | "info" | "warn"; message: string; detail?: unknown }) => void;
  /**
   * Stream a PARTIAL result while the call is still running, so a long tool (a shell
   * command, a build, a download) shows output as it happens instead of appearing to
   * hang and then dumping everything at once.
   *
   * This is the piece a converged `exec`/`process` needs: the native on-prem `AgentTool`
   * has always had an `onUpdate` callback, but the shared contract had none, so adapting
   * a shared definition silently dropped streaming — which is why those two tools could
   * not converge without regressing the on-prem terminal to a frozen prompt.
   *
   * Every parameter is optional and every surface may omit it: a tool MUST treat the
   * absence of `onUpdate` as "nobody is watching" and still return its full result. The
   * partial shape is the same {@link ToolResult}, so a surface renders progress with the
   * exact code path it uses for the final value.
   */
  readonly onUpdate?: (partial: ToolResult) => void;
  /**
   * The host's cost-lever C8 decision (`isCostLeverOn(env, "c8_token_compression", tenantId)`),
   * resolved once by the host — agent-tools has no env. When true AND the surface backs
   * `semantic.compress`, prose-heavy outputs (shell stdout, fetched pages) are compressed.
   * Absent/false = outputs are returned verbatim.
   */
  readonly compressLargeOutputs?: boolean;
  /**
   * The host's cost-lever B2 decision (`isCostLeverOn(env, "c10_outline_first_reads", …)` /
   * the VSIX `builderforce.agent.outlineFirstReads` setting), resolved once by the host —
   * agent-tools has no env. When true, a first whole-file `read_file` (no `offset`/`limit`)
   * of a large file returns the file's OUTLINE plus its first 40 lines instead of paging
   * the whole file at the model. Absent/false = reads behave exactly as before.
   */
  readonly outlineFirstReads?: boolean;
  /** Optional override of the built-in source comparison. */
  readonly runDelta?: import("./analyzeRunDeltaTool.js").RunDeltaPort;
  /** The run efficiency analyzer the ENGINE binds for `analyze_run_efficiency`. Absent on a surface that binds none; the tool then answers `unavailable`. */
  readonly runEfficiency?: import("./analyzeRunEfficiencyTool.js").RunEfficiencyPort;
}

/**
 * A tool's return. `data` is JSON-serialized as the tool message the model reads.
 * `control` lets a tool ask the ENGINE to do something orchestration-level that a
 * tool must not do itself (end the run, pause for a human) — keeping loop policy
 * (finish gates, pause/park) in the engine while the tool stays a thin adapter.
 */
export interface ToolResult {
  /** The payload serialized back to the model. */
  data: Record<string, unknown>;
  /** Set on a failure a tool reports in the MCP error shape (`isError: true`, text `<tool> failed: <message>` in
   *  `content`). `data` still carries `{ ok: false, error }` for callers that read the structured result. */
  isError?: true;
  /** Optional control signal for the engine to interpret after this call. */
  control?: ToolControl;
  /** Optional rich output blocks (generated/fetched media + extra text) for tools that
   *  produce more than JSON — e.g. image/tts/canvas/browser-snapshot. The engine
   *  surfaces these to its host (channel delivery, transcript) ALONGSIDE `data`; a
   *  surface that cannot render media simply ignores them. Keeps `data` the
   *  model-readable JSON while letting media tools live under the one contract. */
  content?: ToolContentBlock[];
}

/** A rich output block a tool can emit via {@link ToolResult.content}. Runtime-agnostic:
 *  `media` carries a path/uri or inline base64 the host resolves; `text` is extra prose. */
export type ToolContentBlock =
  | { type: "text"; text: string }
  | { type: "media"; mediaType: "image" | "audio" | "video"; path?: string; uri?: string; base64?: string; mimeType?: string; hint?: string };

export type ToolControl =
  | { kind: "finish"; summary: string }
  | { kind: "ask_human"; approvalId?: string; question: string };

/**
 * One tool: schema + capability requirements + handler. `args` is the parsed JSON
 * arguments from the model's tool call (validated against the schema by the loop).
 */
export interface WorkspaceExposure {
  /** Protocol name without the workspace namespace. Defaults to the runtime name. */
  name?: string;
  /** An explicit opt-in. Only read tools can run in the aggregate command. */
  batch?: 'auto' | 'input';
  adapter?: 'map' | 'find' | 'size' | 'efficiency' | 'analyze' | 'git' | 'compress' | 'filter';
}

export interface ToolDefinition {
  readonly workspace?: WorkspaceExposure;
  readonly name: string;
  readonly schema: ToolSchema;
  /** Capabilities the surface MUST advertise for this tool to be offered. Empty =
   *  always available (e.g. `finish`). */
  readonly requires: readonly Capability[];
  /**
   * The description to OFFER under a given capability set, when it depends on what the surface
   * grants (a delegation tool that promises background children only where they run live). Absent =
   * `schema` as it stands. The registry applies it when it builds the schemas for a surface.
   */
  describeFor?(caps: ReadonlySet<Capability>): string;
  execute(args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult>;
}

/** Small helper to build a {@link ToolDefinition} with the schema name kept in sync
 *  with `name` (one source of truth). */
export function defineTool(def: {
  name: string;
  description: string;
  parameters: ToolSchema["function"]["parameters"];
  requires?: readonly Capability[];
  workspace?: WorkspaceExposure;
  execute: ToolDefinition["execute"];
}): ToolDefinition {
  return {
    name: def.name,
    ...(def.workspace ? { workspace: def.workspace } : {}),
    requires: def.requires ?? [],
    schema: {
      type: "function",
      function: { name: def.name, description: def.description, parameters: def.parameters },
    },
    execute: def.execute,
  };
}
