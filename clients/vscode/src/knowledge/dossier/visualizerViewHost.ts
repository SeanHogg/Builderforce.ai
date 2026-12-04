/**
 * The Visualization panel as `visualizer.view`'s target: opens or reveals the panel (the opener `registerKnowledgeCommands`
 * configures at activation, over `VisualizationPanel.openKnowledge`), then posts the `knowledge.view` frame. The one entry every
 * caller uses: the agent capability, the `/graph` command and `/explain`. Free of `vscode`, so the agent's tools load without it.
 */

import type { ViewSpec } from "@builderforce/agent-tools/knowledge";
import type { VisualizerViewCapability } from "@builderforce/agent-tools";
import type { KnowledgeViewFrame } from "../knowledgeDossierProtocol";
import { knowledgeRootId } from "../knowledgeRoots";
import { showView, visualizerViewCapability, type ViewShown } from "./visualizerView";
import { viewBroker } from "./viewBroker";

/** Opens or reveals the panel on `frame` and posts it. */
export type KnowledgeViewOpener = (frame: KnowledgeViewFrame) => Promise<void>;

let opener: KnowledgeViewOpener | undefined;

/** Called once at activation (`registerKnowledgeCommands`) with the panel's opener. */
export function configureVisualizerViewHost(open: KnowledgeViewOpener): void {
  opener = open;
}

const deps = {
  broker: viewBroker,
  async open(frame: KnowledgeViewFrame): Promise<void> {
    if (!opener) throw new Error("The visualizer is not available yet.");
    await opener(frame);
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
