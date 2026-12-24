/**
 * The editor's binding of the Model Studio's streamed saves (`modelStudioStreamSave.ts`,
 * `modelStudioSaveFolder.ts`): a save-dialog or folder-dialog URI as a stream target. A `file:`
 * URI is this host's own disk — the part file sits beside the target and is renamed over it. Any
 * other scheme (a remote workspace, a virtual file system) is written to a temp part file first
 * and copied over the target through `vscode.workspace.fs` on a clean close.
 */
import * as vscode from "vscode";
import type { SaveFolderPort } from "./modelStudioSaveFolder";
import type { StreamSaveTarget } from "./modelStudioStreamSave";

/** The last path segment of `uri` (the copy's temp part file is named after it). */
const nameOf = (uri: vscode.Uri): string => uri.path.split("/").filter(Boolean).pop() ?? "download";

/** Where a stream session writes `uri`. */
export function streamTargetOf(uri: vscode.Uri): StreamSaveTarget {
  if (uri.scheme === "file") return { kind: "local", path: uri.fsPath };
  return {
    kind: "copy",
    name: nameOf(uri),
    commit: async (partPath) => {
      await vscode.workspace.fs.copy(vscode.Uri.file(partPath), uri, { overwrite: true });
    },
  };
}

/** A `vscode.FileSystemError` for a path that is not there (read by its `code`, as every provider sets it). */
const isNotFound = (error: unknown): boolean => (error as { code?: unknown } | null)?.code === "FileNotFound";

/** The folder `root` the person chose, as the folder save's port. */
export function saveFolderPortOf(root: vscode.Uri): SaveFolderPort {
  const at = (rel: string): vscode.Uri => vscode.Uri.joinPath(root, ...rel.split("/"));
  return {
    async exists(rel) {
      try {
        await vscode.workspace.fs.stat(at(rel));
        return true;
      } catch (error) {
        if (isNotFound(error)) return false;
        throw error;
      }
    },
    async mkdir(rel) {
      await vscode.workspace.fs.createDirectory(at(rel));
    },
    async remove(rel) {
      try {
        await vscode.workspace.fs.delete(at(rel), { recursive: true, useTrash: false });
      } catch (error) {
        if (!isNotFound(error)) throw error;
      }
    },
    target: (rel) => streamTargetOf(at(rel)),
  };
}
