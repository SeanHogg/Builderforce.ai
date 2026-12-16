/**
 * The editor's assembly of a run's workspace directives: read `.builderforce/`, gate its
 * commands on the person's approval, and hand back the run's {@link RunDirectives}. The
 * ONE entry both chat surfaces call — the panel's run host (`brainRunHostPorts.ts`) and
 * the BuilderForce chat turn (`builderforceTurn.ts`). The assembly itself is `workspaceRunDirectives.ts`; this binds the
 * editor's problem notice and hook-trust prompt to it.
 */

import * as vscode from "vscode";
import { HOOKS_FILE, STARTER_HOOKS_FILE } from "./hookConfig";
import { hookCommandsAllowed } from "./hookTrust";
import type { RunDirectives } from "./runHooks";
import { directivesPath, type WorkspaceDirectives } from "./workspaceDirectives";
import { workspaceRunDirectives } from "./workspaceRunDirectives";

/** Problem sets already reported — a broken file is flagged once, not on every run. */
const reported = new Set<string>();

function reportProblems(root: string, loaded: WorkspaceDirectives): void {
  const { problems } = loaded;
  const key = problems.join("\n");
  if (!problems.length || reported.has(key)) return;
  reported.add(key);
  // The hooks.json of the first scope that has problems; the open folder's when none is named.
  const file = loaded.sources.find((s) => s.hasProblems)?.file ?? directivesPath(root, HOOKS_FILE);
  const open = vscode.l10n.t("Open hooks.json");
  void vscode.window
    .showWarningMessage(vscode.l10n.t("Some entries in .builderforce/hooks.json were skipped: {0}", problems.join("; ")), open)
    .then((choice) => {
      if (choice === open) void vscode.window.showTextDocument(vscode.Uri.file(file));
    });
}

/** A run's rules + hooks, or undefined when the workspace defines neither. */
export async function editorRunDirectives(
  state: vscode.Memento,
  root: string,
  scope: "run" | "subagent",
): Promise<RunDirectives | undefined> {
  return workspaceRunDirectives(root, scope, {
    reportProblems,
    commandsAllowed: (loaded) => hookCommandsAllowed(state, loaded.digest, loaded.hooks),
  });
}

/** Open the workspace's hooks file, creating it from the starter when there is none. */
export async function editWorkspaceHooks(root: string): Promise<void> {
  if (!root) {
    void vscode.window.showInformationMessage(vscode.l10n.t("Open a folder to add workspace hooks."));
    return;
  }
  const uri = vscode.Uri.file(directivesPath(root, HOOKS_FILE));
  try {
    await vscode.workspace.fs.stat(uri);
  } catch {
    await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(STARTER_HOOKS_FILE));
  }
  await vscode.window.showTextDocument(uri);
}
