/**
 * The editor-only half of `diag.typecheck` (docs/done/2026-11.md, deterministic-first PreFetch archive): the
 * problems the language servers ALREADY reported (`vscode.languages.getDiagnostics`) for
 * the files the person is working in, and those files themselves (the open documents in
 * the workspace) — the focus every scoped PreFetch action reads.
 *
 * Diagnostics are AVAILABLE only for a document a language server has open; when none of
 * the focus files is, the shared `tsc --noEmit` executor answers instead.
 */

import { isPathInside, toPosixRel } from "@builderforce/agent-tools/node-path";
import * as vscode from "vscode";
import { PREFETCH_LIST_CAP_LINES, type LspDiagnostics } from "./executors";
import { formatDiagnostic } from "../verify/formatDiagnostic";

const CODE_LANGUAGES = new Set(["typescript", "typescriptreact", "javascript", "javascriptreact"]);

/** Root-relative paths of the workspace's open file documents (the active editor first). */
export function openWorkspaceFiles(root: string): string[] {
  const active = vscode.window.activeTextEditor?.document;
  const docs = [...(active ? [active] : []), ...vscode.workspace.textDocuments];
  const out: string[] = [];
  for (const doc of docs) {
    if (doc.uri.scheme !== "file") continue;
    const posix = toPosixRel(root, doc.uri.fsPath);
    if (!posix || !isPathInside(root, doc.uri.fsPath)) continue;
    if (!out.includes(posix)) out.push(posix);
  }
  return out;
}

/** The language servers' errors and warnings for the open code documents under `root`. */
export const lspDiagnostics: LspDiagnostics = async (root) => {
  const docs = vscode.workspace.textDocuments.filter((d) =>
    d.uri.scheme === "file" && CODE_LANGUAGES.has(d.languageId) && isPathInside(root, d.uri.fsPath));
  if (docs.length === 0) return { available: false, lines: [] };
  const lines: string[] = [];
  for (const doc of docs) {
    const rel = toPosixRel(root, doc.uri.fsPath);
    for (const d of vscode.languages.getDiagnostics(doc.uri)) {
      if ((d.severity ?? 0) > 1) continue; // only errors and warnings count
      lines.push(formatDiagnostic(rel, d));
      if (lines.length >= PREFETCH_LIST_CAP_LINES) return { available: true, lines, files: docs.length };
    }
  }
  return { available: true, lines, files: docs.length };
};
