export { createBrowserMcpTools, type BrowserMcpHost } from './browser.js';
import {
  analyzeCodebaseTool,
  analyzeRunDeltaTool,
  scanTool,
  analyzeCpuProfileTool,
  codeDossierTool,
  fileOutlineTool,
  findSymbolTool,
  repoMapTool,
  savedCodeAnalysisSummary,
  searchCodeTool,
  semanticSearchTool,
  type CapabilityProvider,
  type RepoSemanticCapability,
  type ToolDefinition,
} from "../index.js";
import type { WatchPort } from "../watch-port.js";
import {
  desktopCompressAvailable,
  desktopCompressProse,
} from "../node-desktop.js";
import { extractCodeRefs } from "@builderforce/code/graph";
import { searchWorkspaceCodeIndex, type EmbedderPort } from "../node-code-index/index.js";
import { advertiseName, normalizeInputSchema, type McpToolEntry, type ToolEffect } from "@seanhogg/builderforce-mcp";
import { createMcpServer } from "@seanhogg/builderforce-mcp/server";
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
  requireRoot?: boolean;
  grammar?: () => { wasmDir?: string };
  embedder?: () => Promise<EmbedderPort | undefined>;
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
      return { ok: false, error: `${name} is not available in this workspace (missing capability: ${missing.join(", ")})` };
    }
    if (tool !== analyzeCodebaseTool) return run(workspace, args);
    const data = await run(workspace, args) as { snapshot?: Parameters<typeof savedCodeAnalysisSummary>[0] };
    return data.snapshot ? savedCodeAnalysisSummary(data.snapshot) : data;
  };
}

/** `analyze` spawns processes and writes `.builderforce/code-analysis`: it is a write, approved by the host's opt-in. */
const ANALYZE_ACCESS = { effect: "write", approveWrite: () => true } as const;

export function createWorkspaceMcpTools(resolve: ResolveWorkspace, options: WorkspaceMcpOptions = {}): readonly WorkspaceMcpTool[] {
  const fromTool = (name: string, tool: ToolDefinition, run = fromDefinition(tool)) => {
    const { description, parameters } = tool.schema.function;
    return scopedTool(name, description, parameters, resolve, run);
  };
  const tools = [
    fromTool("search", searchCodeTool),
    fromTool("symbol", findSymbolTool),
    fromTool("outline", fileOutlineTool),
    // Who/what/where/when/why/how of a scope: the shared `code_dossier` tool over the host's `knowledge.dossier` capability.
    fromTool("dossier", codeDossierTool),
    fromTool("map", repoMapTool, workspaceRepoMap),
    fromTool(analyzeCpuProfileTool.name, analyzeCpuProfileTool, checkedWorkspaceTool(analyzeCpuProfileTool)),
    fromTool(scanTool.name, scanTool, checkedWorkspaceTool(scanTool)),
    fromTool(analyzeRunDeltaTool.name, analyzeRunDeltaTool, checkedWorkspaceTool(analyzeRunDeltaTool)),
    ...(options.analyzeCodebase
      ? [scopedTool("analyze", analyzeCodebaseTool.schema.function.description, analyzeCodebaseTool.schema.function.parameters,
        resolve, checkedWorkspaceTool(analyzeCodebaseTool, "analyze"), ANALYZE_ACCESS)]
      : []),
    ...(options.sessionDelta
      ? [scopedTool("session_delta", SESSION_DELTA_DESCRIPTION, SESSION_DELTA_SCHEMA, resolve,
        (workspace, args) => options.sessionDelta!(workspace.root, validateSessionDeltaArgs(args)))]
      : []),
    scopedTool("references", "Verify paths and definitions named in prose against the workspace.", {
      type: "object",
      properties: { texts: { type: "array", maxItems: 50, items: { type: "string", maxLength: 10_000 } } },
      required: ["texts"],
    }, resolve, checkWorkspaceReferences),
    scopedTool("git_history", "Show recent git commits for the workspace or a path in it.", {
      type: "object",
      properties: {
        path: { type: "string", description: "Workspace-relative path to inspect" },
        author: { type: "string", description: "Git author filter" },
        limit: { type: "number", description: "Maximum commits to return (default 20, maximum 50)" },
      },
    }, resolve, workspaceGitHistory),
    scopedTool("find", "Find code definitions and surrounding source by name or intent. Uses a local code index with keyword ranking and embeddings when a local embedder is ready.",
      semanticSearchTool.schema.function.parameters, resolve, (workspace, args) => findWorkspaceCode(workspace, args, options)),
    {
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

export function createWorkspaceMcpServer(tools: readonly WorkspaceMcpTool[], compatibility: readonly WorkspaceMcpTool[] = []) {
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
