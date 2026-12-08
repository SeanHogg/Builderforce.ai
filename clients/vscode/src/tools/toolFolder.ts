/**
 * The workspace folder a model tool works on, shared by the workspace tools that act on one folder
 * (`workspace_add_agent_team`, `workspace_launch_app`): the folder named by the call, the only one open,
 * or the one the run is rooted in. Several open and none named is an error naming them (English: it is
 * the model's tool result).
 */
import * as path from "node:path";
import type { ComposerWorkspacePort, WorkspaceFolderRef } from "../composerCommands/workspacePort";

const samePath = (a: string, b: string): boolean => {
  const norm = (p: string) => path.resolve(p).replace(/[\\/]+$/, "");
  return process.platform === "win32" ? norm(a).toLowerCase() === norm(b).toLowerCase() : norm(a) === norm(b);
};

/** The folder the call works on: the named one, the only one, or the one the run is rooted in. */
export function pickToolFolder(port: ComposerWorkspacePort, root: string, name: unknown): WorkspaceFolderRef | { error: string } {
  const folders = port.folders();
  if (typeof name === "string" && name.trim()) {
    const named = folders.find((folder) => folder.name === name.trim());
    return named ?? { error: `No open workspace folder is named "${name}". Open folders: ${folders.map((f) => f.name).join(", ") || "none"}.` };
  }
  if (folders.length === 1) return folders[0]!;
  if (folders.length === 0) return { name: path.basename(root), path: root };
  return folders.find((folder) => samePath(folder.path, root))
    ?? { error: `Several workspace folders are open; pass \`folder\` as one of: ${folders.map((f) => f.name).join(", ")}.` };
}

/** The editor's workspace port (`vscodeWorkspacePort`), loaded when first called. */
export async function editorWorkspacePort(): Promise<ComposerWorkspacePort> {
  return (await import("../composerCommands/vscodeWorkspacePort")).vscodeWorkspacePort();
}
