/**
 * `visualizer.view` on the editor: the ONE path that puts a {@link ViewSpec} on the Visualization panel. The agent's
 * `visualizer_show` tool, the `/graph` PreFetch row (`builderforce.openKnowledgeGraph`), `/explain` and the chat card's *Show in
 * visualizer* all come through {@link showView}: open or reveal the panel, post `knowledge.view`, wait for
 * `knowledge.viewApplied` (a timeout is an error that says what to do, never a hang).
 *
 * Pure over {@link ViewShowDeps} (the panel is `visualizerViewHost.ts`), so it is tested without the editor.
 */

import type { ViewSpec } from "@builderforce/agent-tools/knowledge";
import type { VisualizerViewCapability } from "@builderforce/agent-tools";
import type { KnowledgeViewFrame } from "../knowledgeDossierProtocol";
import type { ViewBroker } from "./viewBroker";

export interface ViewShowDeps {
  broker: ViewBroker;
  /** Opens or reveals the panel and posts the frame to it; rejects when the panel cannot open. */
  open(frame: KnowledgeViewFrame): Promise<void>;
}

export interface ViewShown {
  drawn: number;
  missing: string[];
  /** Refs the view accepted but could not confirm are lit (a truncated graph); absent when none. */
  pending?: string[];
}

/** Shows `spec` (on `rootId`'s graph when named) and answers what the view drew. */
export async function showView(deps: ViewShowDeps, spec: ViewSpec, rootId?: string): Promise<ViewShown> {
  const frame: KnowledgeViewFrame = { spec, requestId: deps.broker.nextId(), ...(rootId ? { rootId } : {}) };
  // Expected BEFORE the post: a fast webview cannot answer an ask nobody is waiting for.
  const applied = deps.broker.expect(frame);
  try {
    await deps.open(frame);
  } catch (error) {
    deps.broker.cancel(frame.requestId, error instanceof Error ? error : new Error(String(error)));
  }
  const reply = await applied;
  return { drawn: reply.drawn, missing: reply.missing, ...(reply.pending?.length ? { pending: reply.pending } : {}) };
}

/** The capability the agent's `visualizer_show` tool runs on, bound to the root the run works in. */
export function visualizerViewCapability(deps: ViewShowDeps, rootId?: string): VisualizerViewCapability {
  return { show: (spec) => showView(deps, spec, rootId) };
}
