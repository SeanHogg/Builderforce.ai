/**
 * The vscode- and git-bound {@link DossierPorts} of the editor's code dossier (`dossierHost.ts` runs on them):
 *
 *   - the graph: the knowledge service's current view graph of the root (`loadGraph` with `view`);
 *   - the history: `gitHistoryPort`, and the head sha from `recentCommits`;
 *   - the text: files from disk, contained in the root (`resolveInsideRoot`) and size-capped.
 */

import { readFile, stat } from "node:fs/promises";
import type * as vscode from "vscode";
import { gitHistoryPort, recentCommits } from "@builderforce/agent-tools/node-git-history";
import { graphVersionOf } from "../graphBuildProtocol";
import { rootById } from "../knowledgeRoots";
import { loadGraph, log, workspaceFolders } from "../knowledgeService";
import { MAX_SOURCE_FILE_BYTES, resolveInsideRoot } from "../sourcePort";
import type { DossierPorts } from "./knowledgeDossier";

export function dossierHostPorts(ctx: vscode.ExtensionContext): DossierPorts {
  return {
    async graphOf(rootId) {
      const graph = await loadGraph(ctx.secrets, rootId, {}, undefined, undefined, { view: true });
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
