/**
 * The editor's assembly of a run's workspace directives: read `.builderforce/`, gate its
 * commands on the person's approval, and hand back the run's {@link RunDirectives}. The
 * ONE entry both chat surfaces call — the panel's run host (`brainRunHostPorts.ts`) and
 * the BuilderForce chat turn (`builderforceTurn.ts`).
 */

import { standardsBlock } from "@builderforce/run-context";
import * as path from "node:path";
import * as vscode from "vscode";
import { createLocalShell } from "../tools/localShell";
import { HOOKS_FILE, STARTER_HOOKS_FILE } from "./hookConfig";
import { hookCommandsAllowed } from "./hookTrust";
import { createRunHooks, NO_RUN_HOOKS, type RunDirectives } from "./runHooks";
import { directivesPath, loadWorkspaceDirectives, readWorkspaceStandards, type WorkspaceDirectives } from "./workspaceDirectives";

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
  const [loaded, override] = await Promise.all([loadWorkspaceDirectives(root), readWorkspaceStandards(root)]);
  reportProblems(root, loaded);
  const rules = [standardsBlock(override).body, loaded.rules].filter(Boolean).join("\n\n");
  if (loaded.hooks.length === 0) return { rules, hooks: NO_RUN_HOOKS };
  const shell = createLocalShell(root);
  return {
    rules,
    hooks: createRunHooks({
      hooks: loaded.hooks,
      scope,
      commandsAllowed: await hookCommandsAllowed(state, loaded.digest, loaded.hooks),
      // A checkout hook carries its absolute directory; the shell takes a root-relative one.
      shell: (command, options) =>
        shell.run(command, options.cwd && path.isAbsolute(options.cwd) ? { ...options, cwd: path.relative(root, options.cwd) } : options),
    }),
  };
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
