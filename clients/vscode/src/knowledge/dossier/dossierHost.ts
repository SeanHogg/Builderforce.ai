/**
 * The editor's code dossier: {@link KnowledgeDossier} over this host's ports, the webview's `dossier` / `takeView` ops, and the
 * `knowledge.dossier` capability the agent's `code_dossier` tool and the workspace MCP run on. One instance per extension, so
 * every caller shares one cache and one history per head sha.
 *
 * The graph is the one the Visualization panel shows: built in the graph worker (`loadGraph`, `view`), transient here. Nothing of
 * the repository is held on the host's heap beyond the finished dossiers and at most {@link HISTORY_CACHE_KEPT} histories.
 */

import type { DossierCapability } from "@builderforce/agent-tools";
import type { KnowledgeDossierCall } from "../knowledgeDossierProtocol";
import { knowledgeRootId } from "../knowledgeRoots";
import { KnowledgeDossier, type DossierPorts } from "./knowledgeDossier";
import { viewBroker } from "./viewBroker";

let instance: KnowledgeDossier | undefined;

/** Called once at activation (`registerKnowledgeCommands`) with the host's ports (`dossierHostPorts.ts`). */
export function configureDossierHost(ports: DossierPorts): void {
  instance = new KnowledgeDossier(ports);
}

/** The extension's one dossier service. */
export function knowledgeDossier(): KnowledgeDossier {
  if (!instance) throw new Error("The knowledge host is not configured yet.");
  return instance;
}

/** A root named by a caller (the webview, or the model) must be one an open workspace folder holds. */
function assertOpenRoot(dossier: KnowledgeDossier, rootId: string): void {
  if (!dossier.isOpenRoot(rootId)) throw new Error("This folder is not open in the workspace.");
}

/** The webview's `dossier` and `takeView` ops (`knowledgeBridge.ts` registers them in one line). */
export async function knowledgeDossierOp(call: KnowledgeDossierCall, dossier?: KnowledgeDossier): Promise<unknown> {
  switch (call.op) {
    case "takeView": return viewBroker.pendingFrame();
    case "dossier": {
      // The scope is untrusted text: the graph decides what it names.
      const service = dossier ?? knowledgeDossier();
      assertOpenRoot(service, call.rootId);
      return service.dossier({ rootId: call.rootId, scope: call.scope, ...(call.facets ? { facets: call.facets } : {}) });
    }
  }
}

/** The `knowledge.dossier` capability for a run working in `root`; a call may name another root by id. */
export function dossierCapabilityFor(root: string, dossier?: KnowledgeDossier): DossierCapability {
  return {
    async dossier(args) {
      const service = dossier ?? knowledgeDossier();
      if (args.rootId !== undefined) assertOpenRoot(service, args.rootId);
      return service.dossier({
        rootId: args.rootId ?? knowledgeRootId(root),
        ...(args.scope ? { scope: args.scope } : {}),
        ...(args.facets ? { facets: args.facets } : {}),
      });
    },
  };
}
