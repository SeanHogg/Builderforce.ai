/**
 * The editor's code dossier: {@link KnowledgeDossier} over this host's ports, the webview's `dossier` / `takeView` ops, and the
 * `knowledge.dossier` capability the agent's `code_dossier` tool and the workspace MCP run on. One instance per extension, so
 * every caller shares one cache and one history per head sha.
 *
 * The graph is the one the Visualization panel shows: built in the graph worker (`loadGraph`, `view`), transient here. Nothing of
 * the repository is held on the host's heap beyond the finished dossiers and at most {@link HISTORY_CACHE_KEPT} histories.
 */

import { readFile, stat } from "node:fs/promises";
import type * as vscode from "vscode";
import { gitHistoryPort, recentCommits } from "@builderforce/agent-tools/node-git-history";
import type { DossierCapability } from "@builderforce/agent-tools";
import { graphVersionOf } from "../graphBuildProtocol";
import type { KnowledgeDossierCall } from "../knowledgeDossierProtocol";
import { knowledgeRootId, rootById } from "../knowledgeRoots";
import { loadGraph, log, workspaceFolders } from "../knowledgeService";
import { MAX_SOURCE_FILE_BYTES, resolveInsideRoot } from "../sourcePort";
import { KnowledgeDossier, type DossierPorts } from "./knowledgeDossier";
import { viewBroker } from "./viewBroker";

let context: vscode.ExtensionContext | undefined;

/** Called once at activation (`registerKnowledgeCommands`): the dossier reads the graph with the extension's secrets. */
export function configureDossierHost(ctx: vscode.ExtensionContext): void {
  context = ctx;
}

function hostPorts(): DossierPorts {
  return {
    async graphOf(rootId) {
      if (!context) throw new Error("The knowledge host is not configured yet.");
      const graph = await loadGraph(context.secrets, rootId, {}, undefined, undefined, { view: true });
      return graph ? { graph, version: graphVersionOf(graph) } : null;
    },
    rootPath: (rootId) => rootById(rootId, workspaceFolders())?.rootPath,
    // `recentCommits` answers [] for a folder that is not a git work tree.
    headOf: async (rootPath) => (await recentCommits(rootPath, 1, { onWarn: (m) => log("dossier head", m) }))[0]?.sha,
    async historyOf(rootPath, sinceDays, maxCommits) {
      const port = await gitHistoryPort(rootPath, { onWarn: (message) => log("dossier history", message) });
      return port?.commits(sinceDays, maxCommits);
    },
    async readText(rootId, path) {
      const root = rootById(rootId, workspaceFolders());
      const file = root ? await resolveInsideRoot(root, path) : null;
      if (!file) return undefined;
      if ((await stat(file)).size > MAX_SOURCE_FILE_BYTES) return undefined;
      return readFile(file, "utf8");
    },
    onError: (what, error) => log(what, error),
  };
}

let instance: KnowledgeDossier | undefined;

/** The extension's one dossier service. */
export function knowledgeDossier(): KnowledgeDossier {
  return (instance ??= new KnowledgeDossier(hostPorts()));
}

/** A root named by a caller (the webview, or the model) must be one an open workspace folder holds. */
function assertOpenRoot(rootId: string): void {
  if (!rootById(rootId, workspaceFolders())) throw new Error("This folder is not open in the workspace.");
}

/** The webview's `dossier` and `takeView` ops (`knowledgeBridge.ts` registers them in one line). */
export async function knowledgeDossierOp(call: KnowledgeDossierCall, dossier: KnowledgeDossier = knowledgeDossier()): Promise<unknown> {
  switch (call.op) {
    case "takeView": return viewBroker.pendingFrame();
    case "dossier": {
      // The scope is untrusted text: the graph decides what it names.
      assertOpenRoot(call.rootId);
      return dossier.dossier({ rootId: call.rootId, scope: call.scope, ...(call.facets ? { facets: call.facets } : {}) });
    }
  }
}

/** The `knowledge.dossier` capability for a run working in `root`; a call may name another root by id. */
export function dossierCapabilityFor(root: string, dossier: KnowledgeDossier = knowledgeDossier()): DossierCapability {
  return {
    async dossier(args) {
      if (args.rootId !== undefined) assertOpenRoot(args.rootId);
      return dossier.dossier({
        rootId: args.rootId ?? knowledgeRootId(root),
        ...(args.scope ? { scope: args.scope } : {}),
        ...(args.facets ? { facets: args.facets } : {}),
      });
    },
  };
}
