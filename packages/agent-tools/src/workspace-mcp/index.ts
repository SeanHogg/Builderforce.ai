export { createBrowserMcpTools, type BrowserMcpHost } from './browser.js';
import {
  analyzeCodebaseTool,
  CORE_TOOLS, analyzeRunEfficiencyTool, toolSideEffect,
  savedCodeAnalysisSummary,
  semanticSearchTool,
  type CapabilityProvider,
  type RepoSemanticCapability,
  type ToolDefinition,
} from "../index.js";
import { tracePort, workspaceSize } from './analysis.js';
import { batchSchema, runWorkspaceBatch } from './batch.js';
import type { WatchPort } from "../watch-port.js";
import {
  desktopSemanticCapability, desktopCompressAvailable,
  desktopCompressProse,
} from "../node-desktop.js";
import { extractCodeRefs } from "@builderforce/code/graph";
import { searchWorkspaceCodeIndex, type EmbedderPort } from "../node-code-index/index.js";
import { advertiseName, normalizeInputSchema, type McpToolEntry, type ToolEffect } from "@seanhogg/builderforce-mcp";
import { createMcpServer } from "@seanhogg/builderforce-mcp/server";
import { workspaceGit } from './git.js';
import { filterShellOutput } from '../shell-output-filter.js';
import { workspaceRepoMap } from "./repoMap.js";
import {
  SESSION_DELTA_DESCRIPTION, SESSION_DELTA_SCHEMA, validateSessionDeltaArgs, type SessionDeltaHost,
} from "./sessionDelta.js";
import { workspacePath, workspaceRepoRead, workspaceGitHistory } from "./workspaceFiles.js";

export { SESSION_DELTA_DESCRIPTION, validateSessionDeltaArgs, type SessionDeltaArgs, type SessionDeltaHost } from "./sessionDelta.js";

export const WORKSPACE_MCP_INFO = { name: "builderforce-workspace", version: "1.0.0" };
const INDEX_WAIT_MS = 5_000;

interface Workspace {
  root: string;
  caps: CapabilityProvider;
}

type ResolveWorkspace = (root?: string) => Workspace | Promise<Workspace>;

export interface WorkspaceMcpTool extends McpToolEntry {
  batch?: 'auto' | 'input';
  legacyName?: string;
  available?(): Promise<boolean>;
  approveWrite?(args: Record<string, unknown>): boolean | Promise<boolean>;
  run(args: Record<string, unknown>): Promise<unknown>;
}

type WorkspaceHandler = (workspace: Workspace, args: Record<string, unknown>) => Promise<unknown>;

function fromDefinition(tool: ToolDefinition): WorkspaceHandler {
  return async ({ root, caps }, args) => (await tool.execute(args, { workspaceRoot: root, caps })).data;
}

function scopedTool(
  name: string,
  description: string,
  parameters: Record<string, unknown>,
  resolve: ResolveWorkspace,
  run: WorkspaceHandler,
  /** A tool that is not a read (it spawns processes or writes files) says so: clients show it as such and gate it. */
  access: { effect: ToolEffect; approveWrite?: WorkspaceMcpTool["approveWrite"] } = { effect: "read" },
): WorkspaceMcpTool {
  const schema = normalizeInputSchema(parameters);
  return {
    name: advertiseName("workspace", name),
    description,
    inputSchema: normalizeInputSchema({
      ...schema,
      properties: {
        ...schema.properties,
        projectRoot: { type: "string", description: "Absolute path to the workspace root" },
      },
    }),
    outputSchema: { type: 'object', properties: {
      ok: { type: 'boolean' }, error: { type: 'string' },
    }, additionalProperties: true },
    effect: access.effect,
    ...(access.approveWrite ? { approveWrite: access.approveWrite } : {}),
    surfaces: ["workspace"],
    async run({ projectRoot, ...args }) {
      if (projectRoot !== undefined && (typeof projectRoot !== "string" || !projectRoot.trim())) {
        throw new Error("projectRoot must be an absolute workspace path");
      }
      const { root, caps } = await resolve(projectRoot);
      return run({ root, caps: { ...caps, repoRead: workspaceRepoRead(root, caps.repoRead) } }, args);
    },
  };
}

interface WorkspaceMcpOptions {
  /** Supply the host's stable grants to omit unsupported tools at discovery time. */
  capabilities?: CapabilityProvider['capabilities'];
  requireRoot?: boolean;
  grammar?: () => { wasmDir?: string };
  embedder?: () => Promise<EmbedderPort | undefined>;
  /** A host can withdraw local model discovery when its model is unloaded. */
  researchAvailable?: () => boolean;
  /** The host's change feed for the code index (default: the Node `fs.watch` port). */
  watch?: WatchPort;
  /** The host's knowledge root id of a workspace root; names the code index file beside the knowledge index. */
  rootId?: (root: string) => string;
  /**
   * The host's session delta ("what did my session make worse?"). Absent: the `session_delta` tool is not registered, so a
   * host without a delta host never advertises it.
   */
  sessionDelta?: SessionDeltaHost;
  /**
   * Registers `analyze` (`analyze_codebase`: spawns the analyzers, writes `.builderforce/code-analysis`). Opt-in: only a host
   * whose workspaces have a `shell` passes it, so a host without one (the on-prem gateway) never advertises it.
   */
  analyzeCodebase?: true;
}

/** Default index policy for the Workspace catalog and its saved search calls. */
export async function searchWorkspaceMcpIndex(
  input: Omit<Parameters<typeof searchWorkspaceCodeIndex>[0], "embedder" | "waitForIndexMs">,
  // No default model: a host passes its ONE embedder (the declared chain's warm port), and
  // without one the index is exact + lexical.
  loadEmbedder: () => Promise<EmbedderPort | undefined> = async () => undefined,
): ReturnType<typeof searchWorkspaceCodeIndex> {
  const embedder = input.extension ? undefined : await loadEmbedder().catch(() => undefined);
  return searchWorkspaceCodeIndex({ ...input, embedder, waitForIndexMs: INDEX_WAIT_MS });
}

/**
 * The local `repo.semantic` backing over a workspace: `search` is the shared code index
 * ({@link searchWorkspaceMcpIndex}), `repoMap` the reference-ranked repo map
 * ({@link workspaceRepoMap}). The editor and the on-prem runtime serve `semantic_search` /
 * `repo_map` through this when Builderforce Desktop is not answering.
 */
export function workspaceSemantic(
  { root, caps }: Workspace,
  options: Pick<WorkspaceMcpOptions, "grammar" | "embedder" | "watch" | "rootId"> = {},
): RepoSemanticCapability {
  return {
    search: (query, { scope, limit } = {}) => searchWorkspaceMcpIndex({
      root, files: caps.repoRead!, query, limit: limit ?? 8, scope, ...options.grammar?.(),
      ...(options.watch ? { watch: options.watch } : {}),
      ...(options.rootId ? { rootId: options.rootId(root) } : {}),
    }, options.embedder),
    repoMap: (args = {}) => workspaceRepoMap({ caps }, args),
  };
}

/**
 * THE `repo.semantic` resolver every local host shares (the editor and the on-prem runtime):
 * Builderforce Desktop's capability when it answers, else the workspace's own code index and
 * repo map ({@link workspaceSemantic}). A Desktop probe that throws is reported through
 * `onDesktopError` (never swallowed) and falls back to the local index. The host supplies the
 * Desktop probe and the local index factory; the order and the fallback are decided here once.
 */
export async function resolveWorkspaceSemantic(host: {
  desktop: () => Promise<RepoSemanticCapability | undefined>;
  local: () => RepoSemanticCapability;
  onDesktopError: (error: unknown) => void;
}): Promise<RepoSemanticCapability> {
  const desktop = await host.desktop().catch((error: unknown) => { host.onDesktopError(error); return undefined; });
  return desktop ?? host.local();
}

async function findWorkspaceCode(workspace: Workspace, args: Record<string, unknown>, options: WorkspaceMcpOptions) {
  const { root, caps } = workspace;
  return fromDefinition(semanticSearchTool)({ root, caps: { ...caps, semantic: workspaceSemantic(workspace, options) } }, args);
}

async function compressWorkspaceProse(_workspace: Workspace, args: Record<string, unknown>) {
  const { text, rate, kind = "text" } = args;
  if (typeof text !== "string" || text.length > 100_000) {
    throw new Error("text must be a string of at most 100000 characters");
  }
  if (kind !== "markdown" && kind !== "text" && kind !== "log" && kind !== "code") {
    throw new Error("kind must be markdown, text, log, or code");
  }
  if (rate !== undefined && (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0 || rate > 1)) {
    throw new Error("rate must be greater than 0 and at most 1");
  }
  if (!await desktopCompressAvailable()) throw new Error("The workspace compressor is unavailable");
  return desktopCompressProse(text, kind, { ...(rate !== undefined ? { rate } : {}) });
}

async function checkWorkspaceReferences({ root, caps }: Workspace, args: Record<string, unknown>) {
  if (!Array.isArray(args.texts) || args.texts.length > 50
    || !args.texts.every((value) => typeof value === "string" && value.length <= 10_000)) {
    throw new Error("texts must contain up to 50 strings of at most 10000 characters each");
  }
  const byText = args.texts.map((value: string) => extractCodeRefs(value));
  const checks = new Map<string, Promise<"found" | "missing" | "unverified">>();
  const results = [];
  for (const [index, references] of byText.entries()) {
    const missing = [];
    const unverified = [];
    for (const reference of references.slice(0, 50)) {
      const key = `${reference.kind}:${reference.reference}`;
      let check = checks.get(key);
      if (!check && checks.size === 50) {
        unverified.push(reference);
        continue;
      }
      if (!check) {
        check = reference.kind === "path"
          ? workspacePath(root, reference.reference).then((path) => path ? "found" : "missing")
          : caps.symbols?.find(reference.reference, { limit: 50 }).then((result) => {
              const exact = (result.matches ?? []).some((match) => match.name === reference.reference);
              return exact ? "found" : !result.ok || result.partialIndex || result.truncated ? "unverified" : "missing";
            }) ?? Promise.resolve("unverified");
        checks.set(key, check);
      }
      const status = await check.catch(() => "unverified");
      if (status === "missing") missing.push(reference);
      if (status === "unverified") unverified.push(reference);
    }
    results.push({
      index,
      missing,
      ...(unverified.length ? { unverified } : {}),
      ...(references.length > 50 ? { partial: true } : {}),
    });
  }
  return { results };
}

/** Direct execution bypasses the registry, so check the same required capabilities here. */
function checkedWorkspaceTool(tool: ToolDefinition, name = tool.name): WorkspaceHandler {
  const run = fromDefinition(tool);
  return async (workspace, args) => {
    const missing = tool.requires.filter((capability) => !workspace.caps.capabilities.has(capability));
    if (missing.length > 0) {
      return { ok: false, status: "unavailable", error: `${name} is not available in this workspace (missing capability: ${missing.join(", ")})` };
    }
    if (tool !== analyzeCodebaseTool) return run(workspace, args);
    const data = await run(workspace, args) as { snapshot?: Parameters<typeof savedCodeAnalysisSummary>[0] };
    return data.snapshot ? savedCodeAnalysisSummary(data.snapshot) : data;
  };
}

/** `analyze` spawns processes and writes `.builderforce/code-analysis`: it is a write, approved by the host's opt-in. */
const ANALYZE_ACCESS = { effect: "write", approveWrite: () => true } as const;

/** The runtime registry is the source of workspace eligibility. Unmarked tools stay private. */
function workspaceRows(resolve: ResolveWorkspace, options: WorkspaceMcpOptions): WorkspaceMcpTool[] {
  const rows: WorkspaceMcpTool[] = [];
  for (const tool of [...CORE_TOOLS, analyzeRunEfficiencyTool]) {
    const exposure = tool.workspace;
    if (!exposure) continue;
    const { description, parameters } = tool.schema.function;
    const name = exposure.name ?? tool.name;
    const required = exposure.adapter && exposure.adapter !== 'analyze' ? ['repo.read' as const] : tool.requires;
    if (options.capabilities && required.some(cap => !options.capabilities!.has(cap))) continue;
    if (tool === analyzeCodebaseTool) {
      if (options.analyzeCodebase) rows.push(scopedTool(name, description, parameters, resolve,
        checkedWorkspaceTool(tool, name), ANALYZE_ACCESS));
      continue;
    }
    if (toolSideEffect(tool.name) !== 'read') throw new Error('Unapproved workspace tool: ' + tool.name);
    let run: WorkspaceHandler;
    switch (exposure.adapter) {
      case 'git': run = ({ root }, args) => workspaceGit(root, name, args); break;
      case 'filter':
        run = async (_workspace, args) => {
          if (typeof args.text !== 'string' || args.text.length > 1_000_000) throw new Error('Expected bounded command output');
          const grep = typeof args.grep === 'string' ? args.grep : undefined;
          if (grep && grep.length > 500) throw new Error('Filter is too long');
          return { ok: true, ...filterShellOutput(args.text, {
            grep: grep?.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), ignoreCase: args.ignoreCase === true,
            head: typeof args.head === 'number' ? args.head : undefined,
            tail: typeof args.tail === 'number' ? args.tail : undefined,
          }) };
        };
        break;
      case 'compress':
        run = ({ root, caps }, args) => fromDefinition(tool)({ root, caps: {
          ...caps, semantic: desktopSemanticCapability(root, { compress: true }),
        } }, args);
        break;
      case 'map': run = workspaceRepoMap; break;
      case 'size': run = workspaceSize; break;
      case 'find': run = (workspace, args) => findWorkspaceCode(workspace, args, options); break;
      case 'efficiency':
        run = async ({ root, caps }, args) => (await tool.execute(args, {
          workspaceRoot: root, caps, runEfficiency: tracePort,
        })).data;
        break;
      default: run = checkedWorkspaceTool(tool);
    }
    const row = scopedTool(name, description, parameters, resolve, run);
    if (exposure.adapter === 'filter') {
      const { outputId: _id, ...fields } = parameters.properties ?? {};
      row.description = 'Filter supplied command output by literal substring or head/tail. No command execution or retained session access.';
      row.inputSchema = { ...row.inputSchema, properties: { ...fields, projectRoot: row.inputSchema.properties?.projectRoot,
        text: { type: 'string', maxLength: 1_000_000 }, grep: { type: 'string', maxLength: 500 } }, required: ['text'] };
    }
    if (name === 'local_research' && options.researchAvailable) row.available = async () => !!options.researchAvailable?.();
    if (exposure.adapter === 'compress') row.available = desktopCompressAvailable;
    rows.push({ ...row, batch: exposure.batch });
  }
  return [
    ...rows,
    ...(options.sessionDelta
      ? [scopedTool("session_delta", SESSION_DELTA_DESCRIPTION, SESSION_DELTA_SCHEMA, resolve,
        (workspace, args) => options.sessionDelta!(workspace.root, validateSessionDeltaArgs(args)))]
      : []),
    { ...scopedTool("references", "Verify paths and definitions named in prose against the workspace.", {
      type: "object",
      properties: { texts: { type: "array", maxItems: 50, items: { type: "string", maxLength: 10_000 } } },
      required: ["texts"],
    }, resolve, checkWorkspaceReferences), batch: "input" },
    { ...scopedTool("git_history", "Show recent git commits for the workspace or a path in it.", {
      type: "object",
      properties: {
        path: { type: "string", description: "Workspace-relative path to inspect" },
        author: { type: "string", description: "Git author filter" },
        limit: { type: "number", description: "Maximum commits to return (default 20, maximum 50)" },
      },
    }, resolve, workspaceGitHistory), batch: "auto" },
    {
      batch: "input",
      ...scopedTool("compress", "Compress prose with the optional workspace compressor. Code remains verbatim.", {
        type: "object",
        properties: {
          text: { type: "string", maxLength: 100_000 },
          kind: { type: "string", enum: ["markdown", "text", "log", "code"] },
          rate: { type: "number", exclusiveMinimum: 0, maximum: 1 },
        },
        required: ["text"],
      }, resolve, compressWorkspaceProse),
      available: desktopCompressAvailable,
    },
  ];
}

export function createWorkspaceMcpTools(resolve: ResolveWorkspace, options: WorkspaceMcpOptions = {}): readonly WorkspaceMcpTool[] {
  const tools = workspaceRows(resolve, options);
  tools.push(scopedTool("run_all", "Run eligible read-only tools once and report skipped inputs, unavailable capabilities and failures. Never executes writes or browser calls.",
    batchSchema(tools), resolve, (workspace, args) => runWorkspaceBatch(workspaceRows(() => workspace, options), args)));
  tools.push(scopedTool('catalog', 'List registered workspace tools, batch eligibility and unavailable host capabilities.',
    { type: 'object', properties: {} }, resolve, async ({ caps }) => {
      const available = [];
      const unavailable = [];
      for (const tool of tools) {
        if (tool.available && !await tool.available()) {
          unavailable.push({ name: tool.name, reason: tool.name === 'workspace__local_research' ? 'No local research model bound' : 'Workspace compressor unavailable' });
        } else if (tool.name === 'workspace__local_research' && !caps.research) {
          unavailable.push({ name: tool.name, reason: 'No local research model bound' });
        } else available.push({ name: tool.name, effect: tool.effect, batch: tool.batch ?? 'manual' });
      }
      for (const def of CORE_TOOLS) {
        if (!def.workspace) continue;
        const name = advertiseName('workspace', def.workspace.name ?? def.name);
        if (tools.some(tool => tool.name === name)) continue;
        const missing = def.requires.filter(cap => !caps.capabilities.has(cap));
        unavailable.push({ name, reason: missing.length ? 'Missing ' + missing.join(', ') : 'Host opt-in required' });
      }
      if (!options.sessionDelta) unavailable.push({ name: 'workspace__session_delta', reason: 'No session change feed' });
      return { ok: true, available, unavailable };
    }));
  return options.requireRoot ? tools.map((tool) => ({
    ...tool,
    inputSchema: { ...tool.inputSchema, required: ["projectRoot", ...(tool.inputSchema.required ?? [])] },
  })) : tools;
}

export function resolveWorkspaceMcpTool(
  tools: readonly WorkspaceMcpTool[],
  compatibility: readonly WorkspaceMcpTool[],
  name: string,
): WorkspaceMcpTool | null {
  return tools.find((entry) => entry.name === name)
    ?? compatibility.find((entry) => entry.legacyName === name || entry.name === name)
    ?? null;
}

export function createWorkspaceMcpServer(
  tools: readonly WorkspaceMcpTool[],
  compatibility: readonly WorkspaceMcpTool[] = [],
): ReturnType<typeof createMcpServer> {
  return createMcpServer({
    async list() {
      const available: WorkspaceMcpTool[] = [];
      for (const tool of tools) {
        if (!tool.available || await tool.available()) available.push(tool);
      }
      return available;
    },
    resolve: (entries, name) => resolveWorkspaceMcpTool(entries, compatibility, name),
    call: (entry, args) => entry.run(args),
  }, {
    info: WORKSPACE_MCP_INFO,
    gate: { approveWrite: (tool, args) => tools.find((entry) => entry.name === tool.name)?.approveWrite?.(args) ?? false },
  });
}
