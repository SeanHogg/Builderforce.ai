/**
 * What the Knowledge bridge lists and compares: the scope rows (this machine's reviewed roots, the project's, the packs'), the
 * targets (the open workspace folders), and Compare's "before" baseline. Read from the editor's knowledge host
 * (`knowledgeService.ts`); the bridge only routes the calls here.
 */

import * as vscode from "vscode";
import type { KnowledgeGraph } from "@seanhogg/builderforce-memory/knowledge";
import { knowledgeBaseline } from "./knowledgeBaseline";
import type { KnowledgeScopeRow, KnowledgeTargetRow } from "./knowledgeProtocol";
import { reviewedRoots, rootById, rootForPath, type KnowledgeRoot } from "./knowledgeRoots";
import { linkedKnowledgeClient, openRoot, workspaceFolders } from "./knowledgeService";
import { packScopeRows } from "./packs/packRoots";

export const isGraph = (answer: unknown): answer is KnowledgeGraph =>
  !!answer && typeof answer === "object" && Array.isArray((answer as KnowledgeGraph).nodes) && Array.isArray((answer as KnowledgeGraph).edges);

export async function scopeRows(workspaceState: vscode.Memento, secrets: vscode.SecretStorage): Promise<KnowledgeScopeRow[]> {
  const client = linkedKnowledgeClient(secrets);
  // What this machine reviewed, linked or not. A root listed under its old id resolves to its current one (its snapshot migrated on read).
  const here = (await Promise.all([...new Set(reviewedRoots(workspaceState)
    .map((listed) => rootById(listed, workspaceFolders()))
    .filter((root): root is NonNullable<typeof root> => !!root)
    .map((root) => root.rootId))].map(async (rootId) => {
    const root = rootById(rootId, workspaceFolders());
    return root ? (await openRoot(secrets, root).store.scopes()).filter((s) => s.rootId === rootId) : [];
  }))).flat();
  // Linked: the project's other roots (teammates', packs) are listed beside them; unreachable adds nothing.
  const there = client ? await client.scopes().catch(() => []) : [];
  const rows = [...here, ...there.filter((s) => !here.some((h) => h.rootId === s.rootId))];
  // A root no folder here holds has no local tree: it is the server's graph, shown read-only (the pack-row seam).
  const listed = rows.map((r) => ({
    rootId: r.rootId, title: r.title, packs: r.packs, ...(r.lastReviewedAt ? { lastReviewedAt: r.lastReviewedAt } : {}),
    ...(rootById(r.rootId, workspaceFolders()) ? {} : { readOnly: true as const, serverOnly: true as const }),
  }));
  return [...listed, ...packScopeRows()];
}

/** The root of each open workspace folder: where the run records of this window live. */
export function workspaceRoots(): KnowledgeRoot[] {
  const folders = workspaceFolders();
  return folders.flatMap((f) => rootForPath(f.path, folders) ?? []);
}

export function targetRows(): KnowledgeTargetRow[] {
  const folders = workspaceFolders();
  return folders.flatMap((f) => {
    const root = rootForPath(f.path, folders);
    return root ? [{ id: root.rootId, kind: "workspace" as const, title: root.title }] : [];
  });
}

/**
 * Compare's "before": the root's previous review on the platform, `comparable` by memory's rules with the `reasons` it is
 * not (PRD 41 §C9; the view shows them localized); none for a local root.
 */
export async function baselineOf(secrets: vscode.SecretStorage, rootId: string): Promise<{ graph: unknown; comparable: boolean; reasons?: string[]; rev?: string } | null> {
  const client = linkedKnowledgeClient(secrets);
  if (!client) return null;
  const scope = (await client.scopes()).find((s) => s.rootId === rootId);
  if (!scope?.previousDigest) return null;
  const graph = await client.graph(rootId, { at: scope.previousDigest });
  // `previousMeasured`: what the platform stored for THAT review; the after side is what the shown graph's review recorded —
  // this machine's local scope when the root is here, else the platform's latest (absent = unknown, never comparable).
  const root = rootById(rootId, workspaceFolders());
  const local = root ? (await openRoot(secrets, root).store.scopes()).find((s) => s.rootId === rootId) : undefined;
  const after = local
    ? { rootId, packs: local.packs, measured: local.measured, local: true }
    : { rootId, packs: scope.packs, measured: scope.measured, local: false };
  return isGraph(graph) ? knowledgeBaseline(graph, scope.previousMeasured, after, scope.previousCommitSha) : graph ? { graph, comparable: false } : null;
}
