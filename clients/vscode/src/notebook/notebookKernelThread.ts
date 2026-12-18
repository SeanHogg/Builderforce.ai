"use strict";
/**
 * The notebook kernel's worker THREAD (`esbuild.mjs` → `out/notebookKernelThread.js`), started per cell
 * by `hostNotebookKernel.ts` with an empty `env` and no `execArgv`. It runs the cell in a QuickJS
 * isolate (`quickjsCell.ts`) and posts one kernel-protocol reply. Everything it receives is a string
 * or a number; everything it posts is built from host-parsed JSON or a fixed label — never an
 * engine error's text, which is internal.
 */

import { parentPort, workerData } from "node:worker_threads";
import { cellReply, loadQuickJS, runCellInQuickJS } from "./quickjsCell";

interface ThreadInput {
  wasmFile: string;
  program: string;
  source: string;
  frameJson: string;
  timeoutMs: number;
  failedLabel: string;
  tooLargeLabel: string;
}

const input = workerData as ThreadInput;

loadQuickJS(input.wasmFile)
  .then((QuickJS) => cellReply(runCellInQuickJS(QuickJS, input), input.timeoutMs, { failed: input.failedLabel, tooLarge: input.tooLargeLabel }))
  .catch(() => ({ ok: false as const, error: input.failedLabel, runtimeMs: 0 }))
  .then((reply) => parentPort?.postMessage(reply));
