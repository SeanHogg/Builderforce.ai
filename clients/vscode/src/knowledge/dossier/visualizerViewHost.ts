/**
 * The Visualization panel as `visualizer.view`'s target: opens or reveals the panel (`VisualizationPanel.openKnowledge`, which
 * also hands a still-booting view its first focus), then posts the `knowledge.view` frame. The one entry every caller uses:
 * the agent capability, the `/graph` command and `/explain`.
 */

import type * as vscode from "vscode";
import type { ViewSpec } from "@builderforce/agent-tools/knowledge";
import type { VisualizerViewCapability } from "@builderforce/agent-tools";
import { VisualizationPanel } from "../../panels/visualizationPanel";
import { KNOWLEDGE_VIEW, type KnowledgeViewFrame } from "../knowledgeDossierProtocol";
import { knowledgeRootId } from "../knowledgeRoots";
import { showView, visualizerViewCapability, type ViewShown } from "./visualizerView";
import { viewBroker } from "./viewBroker";

let context: vscode.ExtensionContext | undefined;

/** Called once at activation (`registerKnowledgeCommands`). */
export function configureVisualizerViewHost(ctx: vscode.ExtensionContext): void {
  context = ctx;
}

const deps = {
  broker: viewBroker,
  async open(frame: KnowledgeViewFrame): Promise<void> {
    if (!context) throw new Error("The visualizer is not available yet.");
    await VisualizationPanel.openKnowledge(context, { focus: frame.spec.highlight ?? [], ...(frame.rootId ? { rootId: frame.rootId } : {}) });
    VisualizationPanel.postToCurrent({ type: KNOWLEDGE_VIEW, ...frame });
  },
};

/** Puts `spec` on the Visualization panel and answers what it drew. */
export function showInVisualizer(spec: ViewSpec, rootId?: string): Promise<ViewShown> {
  return showView(deps, spec, rootId);
}

/** The `visualizer.view` capability for a run working in `root`. */
export function visualizerCapabilityFor(root: string): VisualizerViewCapability {
  return visualizerViewCapability(deps, knowledgeRootId(root));
}
