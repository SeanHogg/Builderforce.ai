/**
 * The code dossier's wire (docs/specs/code-dossier.md §6, §7), kept out of `knowledgeProtocol.ts` (which only joins
 * {@link KnowledgeDossierCall} into its `KnowledgeCall` union):
 *
 *   webview → host  `knowledge.call` op `dossier` — the dossier of one scope of a root (`KnowledgeGraphSource.dossier`);
 *   webview → host  `knowledge.call` op `takeView` — the view the host asked for before this webview listened (a panel that was
 *                   still booting); it stays pending until the webview confirms it;
 *   host → webview  `knowledge.view`        — apply this {@link ViewSpec} ({@link KnowledgeViewFrame});
 *   webview → host  `knowledge.viewApplied` — it was applied: what was drawn and what the spec named that is not on the map.
 */

import type { CodeDossier, DossierFacet, ViewSpec } from "@builderforce/agent-tools/knowledge";

export type KnowledgeDossierCall =
  | { op: "dossier"; rootId: string; scope: string; facets?: DossierFacet[] }
  | { op: "takeView" };

export const KNOWLEDGE_VIEW = "knowledge.view";
export const KNOWLEDGE_VIEW_APPLIED = "knowledge.viewApplied";

/** host → webview: apply `spec`. `requestId` names the ask, so the applied frame answers THIS one. */
export interface KnowledgeViewFrame {
  spec: ViewSpec;
  requestId: string;
  /** The root the spec is about, when the ask named one (the view loads it first). */
  rootId?: string;
}

/** webview → host: the view applied the spec of `requestId`. */
export interface KnowledgeViewAppliedFrame {
  requestId: string;
  title: string;
  drawn: number;
  missing: string[];
  /** Refs accepted on a truncated graph that the view could not confirm are lit (not counted in `drawn`). Absent when none. */
  pending?: string[];
  /** The view could not apply the spec (its graph is empty, failed or not reviewed here, or applying threw): the ask is rejected with this, never left to time out. */
  error?: string;
}

/** The `dossier` op's answer. */
export type KnowledgeDossierReply = CodeDossier;
