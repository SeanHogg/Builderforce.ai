/** Export the persisted scope, facts, manifest and retrieval cards from the latest explicit review. */
import * as vscode from "vscode";
import {
  packFromStore,
  type PackProvenance, type PortableKnowledgePack,
} from "@builderforce/agent-tools/knowledge";
import type { Extracted } from "@seanhogg/builderforce-memory/knowledge";
import { storedGraphOffThread } from "../graphWorker";
import type { KnowledgeRoot } from "../knowledgeRoots";
import { log, openRoot, type OpenRoot } from "../knowledgeService";

/**
 * The extract cache of a root, keyed by content hash — read THROUGH the root's one local store (its log, else a
 * legacy snapshot's `extracted`), never from the snapshot file: the snapshot no longer holds it.
 */
async function extractedOf(open: OpenRoot, rootId: string): Promise<Record<string, Extracted[]>> {
  try {
    return await open.local.extractedEntries();
  } catch (error) {
    log(`pack extracted ${rootId}`, error);
    return {};
  }
}

/** A reviewed root's pack: its own scope, facts, relations, extracted cache and retrieval cards, with the review's provenance when known. */
export async function packOfRoot(
  context: vscode.ExtensionContext,
  root: KnowledgeRoot,
  name: string,
  provenance?: PackProvenance,
): Promise<PortableKnowledgePack> {
  const open = openRoot(context.secrets, root);
  return packFromStore({
    name,
    rootId: root.rootId,
    title: root.title,
    store: open.store,
    manifest: open.manifest,
    extracted: await extractedOf(open, root.rootId),
    ...(provenance ? { provenance } : {}),
    onError: (error) => log(`pack cards ${root.rootId}`, error),
    // The cards' graph is built in the graph worker from the folder's file, never on this thread.
    storedGraph: () => storedGraphOffThread({ folderPath: root.folderPath, rootId: root.rootId }, open.local),
  });
}

/** Pack the last completed review. A missing scope cannot overwrite a pack with empty knowledge. */
export async function storedPackScope(context: vscode.ExtensionContext, root: KnowledgeRoot): Promise<PackProvenance | undefined> {
  const open = openRoot(context.secrets, root);
  await open.migrated;
  const scope = (await open.store.scopes()).find((entry) => entry.rootId === root.rootId);
  if (!scope) {
    void vscode.window.showWarningMessage(vscode.l10n.t("BuilderForce: no reviewed folder or loaded knowledge pack to export yet."));
    return undefined;
  }
  return scope.lastReviewedAt ? { reviewedAt: scope.lastReviewedAt } : {};
}
