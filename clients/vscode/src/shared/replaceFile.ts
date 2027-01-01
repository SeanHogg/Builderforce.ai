import * as vscode from "vscode";
import { temporaryPathFor, writeFileAtomically } from "../localFirst/localFirstAtomicFile";
import { isFileNotFound } from "./fileSystemErrors";
import { messageOf } from "./messageOf";

/** Whether a file is there; undefined when the file system cannot tell. */
async function isThere(uri: vscode.Uri): Promise<boolean | undefined> {
  try {
    await vscode.workspace.fs.stat(uri);
    return true;
  } catch (error) {
    return isFileNotFound(error) ? false : undefined;
  }
}

/** Remove a temporary file after `error`, whose message also says when that failed. */
async function discard(temp: vscode.Uri, error: unknown): Promise<void> {
  try {
    await vscode.workspace.fs.delete(temp);
  } catch (left) {
    // The error keeps its type: callers tell a refusal from a failure by it.
    if (!isFileNotFound(left) && error instanceof Error) error.message = `${error.message} (${messageOf(left)})`;
  }
}

/**
 * Replace `name` in `dir` with `text`, written to a temporary file beside it first. `beforeReplace` runs right before the new file
 * takes the old one's place; when it rejects, the old one stays.
 *
 * On disk the replacement is atomic (`writeFileAtomically`): the file is the old one or the new one, also after a crash. Any other
 * file system goes through VS Code's rename, which may DELETE the old file and then move the new one: when that move fails and the
 * old file is gone, the temporary file is the only copy left, so it is kept and the error names it.
 */
export async function replaceFile(dir: vscode.Uri, name: string, text: string, beforeReplace?: () => Promise<void>): Promise<void> {
  const fs = vscode.workspace.fs;
  const target = vscode.Uri.joinPath(dir, name);
  await fs.createDirectory(dir);
  if (target.scheme === "file") return writeFileAtomically(target.fsPath, text, target.fsPath, beforeReplace);

  const tempName = temporaryPathFor(name);
  const temp = vscode.Uri.joinPath(dir, tempName);
  let before: boolean | undefined;
  try {
    await fs.writeFile(temp, new TextEncoder().encode(text));
    before = await isThere(target);
    await beforeReplace?.();
  } catch (error) {
    await discard(temp, error);
    throw error;
  }
  try {
    await fs.rename(temp, target, { overwrite: true });
  } catch (error) {
    if (before !== false && (await isThere(target)) !== true) {
      throw new Error(vscode.l10n.t("{0} was removed but the new file could not take its place. Its content is kept in {1}: {2}", name, tempName, messageOf(error)), { cause: error });
    }
    await discard(temp, error);
    throw error;
  }
}
