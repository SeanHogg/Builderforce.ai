/**
 * Localized copy for the Visualization panel's own chrome, merged into the panel's label bundle like every
 * other host string (`workspaceInit.ts`). The Knowledge view's own copy (the Changes sheet included) is the
 * web's `knowledgeGraph.*` catalog, read in the webview through the ONE labels adapter
 * (`frontend/src/lib/knowledge/labels.ts`).
 */

import * as vscode from "vscode";

export function knowledgeViewLabels(): Record<string, string> {
  const t = vscode.l10n.t;
  return {
    "viz.knowledgeFailed": t("The Knowledge view hit an error."),
  };
}
