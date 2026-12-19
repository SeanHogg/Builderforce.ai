/**
 * The ONE test for what `vscode.workspace.fs` rejected with: a `vscode.FileSystemError` carrying the given code
 * ("FileNotFound", "FileExists", "NoPermissions", "Unavailable", …). Adapters map only the codes they mean to absorb and
 * propagate every other failure — a lock or a permission error is never "no file".
 */

import * as vscode from "vscode";

export const isFileSystemError = (error: unknown, code: string): boolean =>
  error instanceof vscode.FileSystemError && error.code === code;

/** The path does not exist: the only read failure an adapter may answer with "nothing there". */
export const isFileNotFound = (error: unknown): boolean => isFileSystemError(error, "FileNotFound");
