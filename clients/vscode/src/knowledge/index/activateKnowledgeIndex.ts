/**
 * Activation of the editor's knowledge index (`hostKnowledgeIndex.ts`): the workspace
 * folders and the workspace fs it persists through, and the save / delete events that
 * re-seed the workspace repository's code cards (debounced by the registry) — only for a
 * file under a root knowledge runs for (`visualizerSession.knowledgeRunsAt`: a Visualizer
 * the person pressed Run on). A save elsewhere re-seeds nothing.
 */

import * as vscode from "vscode";
import type { KnowledgeIndexFiles } from "@builderforce/agent-tools/knowledge-index";
import { logLine } from "../../diagnostics/errorReporter";
import { isFileNotFound } from "../../shared/fileSystemErrors";
import { messageOf } from "../../shared/messageOf";
import { createExclusiveFile } from "@builderforce/agent-tools/node-index-layout";
import { configureHostKnowledgeIndex, markKnowledgeFileChanged } from "./hostKnowledgeIndex";
import { knowledgeRunsAt } from "../visualizerSession";

const uriOf = (path: string): vscode.Uri => vscode.Uri.file(path);

/**
 * The index's files through `vscode.workspace.fs` (bytes; an atomic rename over the old index). `read` answers "no file"
 * (undefined) ONLY for `FileNotFound`; any other failure (a lock, a permission, an unavailable provider) propagates, so the
 * host tells an unreadable index from a missing one and never saves the stand-in it serves over the last good file (G128).
 */
export function workspaceIndexFiles(): KnowledgeIndexFiles {
  const fs = vscode.workspace.fs;
  return {
    async read(path) {
      try {
        return await fs.readFile(uriOf(path));
      } catch (error) {
        if (isFileNotFound(error)) return undefined;
        throw error;
      }
    },
    write: (path, bytes) => Promise.resolve(fs.writeFile(uriOf(path), bytes)),
    rename: (from, to) => Promise.resolve(fs.rename(uriOf(from), uriOf(to), { overwrite: true })),
    mkdir: (dir) => Promise.resolve(fs.createDirectory(uriOf(dir))),
    remove: (path) => Promise.resolve(fs.delete(uriOf(path), { useTrash: false })),
    async list(dir) {
      try {
        return (await fs.readDirectory(uriOf(dir))).filter(([, type]) => type === vscode.FileType.File).map(([name]) => name);
      } catch (error) {
        if (isFileNotFound(error)) return [];
        throw error;
      }
    },
    // The workspace fs has no exclusive create; the index is a file on this disk.
    createExclusive: createExclusiveFile,
  };
}

export function activateKnowledgeIndex(): vscode.Disposable[] {
  // The embedder (the declared chain's Bonsai) is wired where the native engine is: `extension.ts`.
  configureHostKnowledgeIndex({
    workspaceRoots: () => (vscode.workspace.workspaceFolders ?? []).map((f) => f.uri.fsPath),
    files: workspaceIndexFiles(),
    onError: (e) => logLine(`[knowledge-index] ${messageOf(e)}`),
  });
  const changed = (fsPath: string): void => { if (knowledgeRunsAt(fsPath)) markKnowledgeFileChanged(fsPath); };
  return [
    vscode.workspace.onDidSaveTextDocument((doc) => changed(doc.uri.fsPath)),
    vscode.workspace.onDidDeleteFiles((e) => e.files.forEach((uri) => changed(uri.fsPath))),
  ];
}
