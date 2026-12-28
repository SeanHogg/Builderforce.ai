import { isAbsolute, relative, resolve } from "node:path";
import * as vscode from "vscode";
import { createWorkspaceMcpTools, WORKSPACE_MCP_INFO } from "@builderforce/agent-tools/workspace-mcp";
import type { EntityDestination } from "@builderforce/local-first";
import { hostLog } from "../host/hostLog";
import { editorSessionDelta } from "../runDelta/editorSessionDelta";
import { chatAccountDestination } from "../auth/chatAccount";
import { canManageActiveWorkspace } from "../bfApi";
import { localBrainApplication } from "../localFirst/localFirstStore";
import { createProjectMemoryMcpTools } from "../memory/projectMemoryMcp";
import { getSelectedProject, onProjectChange } from "../project/projectState";
import { knowledgeRootId } from "../knowledge/knowledgeRoots";
import { dossierCapabilityFor } from "../knowledge/dossier/dossierHost";
import { buildLocalCapabilityProvider, LOCAL_SURFACE_CAPS } from "../tools/localCapabilities";
import { localResearchPort } from "../localResearch/researchPort";
import { editorResearchCapability } from "../localResearch/researchCapability";
import { findRipgrep } from "../tools/ripgrep";
import { hostEmbedder } from "@builderforce/agent-tools/knowledge-index";
import { startWorkspaceMcpListener } from "./workspaceMcpListener";
import { vscodeWatchPort } from "./workspaceSymbolWatch";
import { symbolGrammarOptions } from "./workspaceSymbols";
import { createWorldReportMcpTool } from "../agentWorld/worldReportMcpTool";

function trustedWorkspaceRoots(): string[] {
  if (!vscode.workspace.isTrusted) return [];
  return (vscode.workspace.workspaceFolders ?? [])
    .filter(({ uri }) => uri.scheme === "file" || uri.scheme === "vscode-remote")
    .map(({ uri }) => resolve(uri.fsPath));
}

/**
 * `reportToWorld`: the Agent World hub's `report` (`installAgentWorld`), for the `world_report` tool. Called at CALL time, so the
 * hub may be installed after the server is registered.
 */
export function registerWorkspaceMcp(
  context: vscode.ExtensionContext,
  synchronizeMemory?: (destination: EntityDestination) => Promise<boolean>,
  reportToWorld?: (raw: unknown) => void,
): void {
  if (typeof vscode.lm?.registerMcpServerDefinitionProvider !== "function") return;
  const changed = new vscode.EventEmitter<void>();
  const sessionDeltaOf = editorSessionDelta(context.secrets);
  const workspaceTools = createWorkspaceMcpTools((requestedRoot) => {
    const roots = trustedWorkspaceRoots();
    const root = requestedRoot && isAbsolute(requestedRoot)
      ? roots.find((folder) => relative(folder, requestedRoot) === "")
      : requestedRoot === undefined && roots.length === 1 ? roots[0] : undefined;
    if (!root) throw new Error("Choose an open, trusted workspace folder as projectRoot");
    return { root, caps: buildLocalCapabilityProvider(root, { ripgrep: findRipgrep, research: editorResearchCapability(root), dossier: dossierCapabilityFor(root) }) };
  }, { capabilities: LOCAL_SURFACE_CAPS, researchAvailable: () => !!localResearchPort(), grammar: symbolGrammarOptions, watch: vscodeWatchPort(), rootId: knowledgeRootId, embedder: hostEmbedder,
    // The editor's ONE session delta (lazy: the delta host loads on the first call, not at registration).
    sessionDelta: (root, args) => sessionDeltaOf(root, args),
    // The editor's workspaces have a shell: `analyze` is offered here and nowhere a shell is absent (the on-prem gateway).
    analyzeCodebase: true,
  });
  // The local store opens on the first memory call, not at registration: the listener and the
  // workspace tools never need it, and `localBrainApplication` memoizes per context.
  const local = {
    get store() { return localBrainApplication(context).store; },
    get deviceId() { return localBrainApplication(context).deviceId; },
  };
  const activeWorkspace = () => {
    const account = trustedWorkspaceRoots().length ? chatAccountDestination() : undefined;
    return account?.kind === "bound" ? account : undefined;
  };
  const projectMemoryTools = createProjectMemoryMcpTools({
    get store() { return local.store; },
    get deviceId() { return local.deviceId; },
    activeProject: () => {
      const account = activeWorkspace();
      const project = getSelectedProject();
      if (!project || !account) return undefined;
      return { ...account, projectId: String(project.id) };
    },
    activeWorkspace,
    synchronize: synchronizeMemory,
    mayWrite: () => canManageActiveWorkspace(context.secrets),
  });
  const tools = [...workspaceTools, ...projectMemoryTools, ...(reportToWorld ? [createWorldReportMcpTool(reportToWorld, () => trustedWorkspaceRoots().length > 0)] : [])];

  let listener: ReturnType<typeof startWorkspaceMcpListener> | undefined;
  let disposed = false;
  context.subscriptions.push(
    vscode.lm.registerMcpServerDefinitionProvider("builderforce.workspace", {
      onDidChangeMcpServerDefinitions: changed.event,
      async provideMcpServerDefinitions(token) {
        if (disposed || token.isCancellationRequested || trustedWorkspaceRoots().length === 0) return [];
        try {
          listener ??= startWorkspaceMcpListener(tools);
          const server = await listener;
          if (disposed || token.isCancellationRequested || trustedWorkspaceRoots().length === 0) return [];
          return [new vscode.McpHttpServerDefinition(
            vscode.l10n.t("BuilderForce Workspace"),
            vscode.Uri.parse(server.url),
            { Authorization: server.authorization },
            WORKSPACE_MCP_INFO.version,
          )];
        } catch (error) {
          listener = undefined;
          hostLog(`Workspace MCP could not start: ${error instanceof Error ? error.message : String(error)}`);
          return [];
        }
      },
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(() => changed.fire()),
    vscode.workspace.onDidGrantWorkspaceTrust(() => changed.fire()),
    onProjectChange(() => changed.fire()),
    changed,
    { dispose: () => {
      disposed = true;
      void listener?.then((server) => server.dispose(), () => undefined);
    } },
  );
}
