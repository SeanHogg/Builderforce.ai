/**
 * The webview's `notebook.run` request (UX-G019): validate it, load the shipped kernel program,
 * and run the cell in the host's sandboxed kernel (`hostNotebookKernel.ts`). Always answers with a
 * kernel-protocol reply — a refusal is an `{ ok: false, error }` cell result, never a hung request.
 */

import * as path from "node:path";
import * as vscode from "vscode";
import type { NotebookKernelReply } from "@builderforce/creation-canvas-contract";
import { messageOf } from "../shared/messageOf";
import {
  loadNotebookProgram, NOTEBOOK_PROGRAM_FILE, NOTEBOOK_THREAD_FILE, NOTEBOOK_WASM_FILE, parseNotebookRequest, runHostNotebookCell,
} from "./hostNotebookKernel";

export async function answerNotebookRun(extensionPath: string, raw: Record<string, unknown>): Promise<NotebookKernelReply> {
  const cell = parseNotebookRequest(raw);
  if (!cell) return { ok: false, error: vscode.l10n.t("The notebook cell request was not understood."), runtimeMs: 0 };
  const out = path.join(extensionPath, "out");
  let program: string;
  try {
    program = loadNotebookProgram(path.join(out, NOTEBOOK_PROGRAM_FILE));
  } catch (error) {
    return { ok: false, error: vscode.l10n.t("The notebook kernel could not start: {0}", messageOf(error)), runtimeMs: 0 };
  }
  return runHostNotebookCell(
    { threadFile: path.join(out, NOTEBOOK_THREAD_FILE), wasmFile: path.join(out, NOTEBOOK_WASM_FILE), program },
    cell,
    {
      stopped: vscode.l10n.t("The notebook kernel stopped before the cell finished."),
      noReply: vscode.l10n.t("The cell produced no result."),
      busy: vscode.l10n.t("Other notebook cells are still running. Try again when they finish."),
      tooLarge: vscode.l10n.t("The cell's result is too large to show."),
    },
  );
}
