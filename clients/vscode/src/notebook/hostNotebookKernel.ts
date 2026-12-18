/**
 * The canvas notebook KERNEL for the VS Code webview (UX-G019), run in the extension host.
 *
 * ── WHY NOT IN THE WEBVIEW ───────────────────────────────────────────────────────
 * The web runs every `js` cell in a same-origin Worker (`frontend/public/workers/notebook-worker.js`)
 * whose OWN response CSP grants `'unsafe-eval'`. A webview has no such option: its document
 * origin (`vscode-webview://…`) serves no files, a worker URL from the extension's resource
 * origin is cross-origin (the Worker constructor refuses it), and a `blob:`/`data:` worker
 * inherits the page CSP, so compiling cells would need `'unsafe-eval'` on the whole panel —
 * which `webviewBundleShell.ts` forbids. So the webview hands the cell here.
 *
 * ── THE SANDBOX ──────────────────────────────────────────────────────────────────
 * NOT `node:vm`: Node documents it as no security boundary, and a cell (often written by an agent,
 * or arriving on a shared canvas) reached `process` through a getter the host read in its catch plus
 * `Error.prepareStackTrace`/`CallSite.getThis()`. The SAME worker program now runs in a QuickJS
 * isolate compiled to WebAssembly (`quickjsCell.ts`): a separate heap where no host object exists,
 * with only strings crossing either way, an interrupt deadline, and memory and stack limits. Around
 * it, defence in depth:
 *   - one `worker_threads` thread per cell (`notebookKernelThread.ts`), strict mode, empty `env`, no
 *     `execArgv`, a V8 heap limit, terminated by the host at the budget plus a grace;
 *   - at most {@link MAX_CONCURRENT_CELLS} cells in flight per extension host — more are refused;
 *   - a request over {@link MAX_NOTEBOOK_SOURCE_CHARS} / {@link MAX_NOTEBOOK_FRAME_CHARS} is refused.
 */

import { readFileSync } from "node:fs";
import { Worker } from "node:worker_threads";
import { NOTEBOOK_CELL_TIMEOUT_MS, type NotebookKernelReply } from "@builderforce/creation-canvas-contract";
import { messageOf } from "../shared/messageOf";
import { MAX_NOTEBOOK_FRAME_CHARS, MAX_NOTEBOOK_FRAME_ROWS, MAX_NOTEBOOK_SOURCE_CHARS } from "./notebookLimits";

/** Where the build copies the web's kernel program (`esbuild.mjs` → `copyNotebookKernel`), under `out/`. */
export const NOTEBOOK_PROGRAM_FILE = "notebook-worker.js";
/** The thread bundle (`esbuild.mjs` → `notebookThread`), under `out/`. */
export const NOTEBOOK_THREAD_FILE = "notebookKernelThread.js";
/** The QuickJS engine (`@jitl/quickjs-wasmfile-release-sync`'s `.wasm`, copied by `copyNotebookKernel`), under `out/`. */
export const NOTEBOOK_WASM_FILE = "quickjs-notebook.wasm";

/** Thread start-up and engine instantiation are not the cell's time: the host's terminate fires this long after the budget. */
export const NOTEBOOK_THREAD_GRACE_MS = 500;
/** Cells in flight at once in one extension host; one more is refused, not queued. */
export const MAX_CONCURRENT_CELLS = 2;

/** The thread's V8 heap ceiling (the QuickJS heap has its own, smaller limit inside it). */
const THREAD_HEAP_MB = 256;

/** The thread handle the kernel uses — a seam, so tests can observe spawn options and termination. */
export interface NotebookThread {
  on(event: "message", listener: (reply: NotebookKernelReply) => void): unknown;
  on(event: "messageerror", listener: (error: Error) => void): unknown;
  on(event: "error", listener: (error: Error) => void): unknown;
  on(event: "exit", listener: (code: number) => void): unknown;
  terminate(): unknown;
}

export type NotebookThreadOptions = NonNullable<ConstructorParameters<typeof Worker>[1]>;

export interface HostNotebookSeams {
  spawn?: (file: string, options: NotebookThreadOptions) => NotebookThread;
}

/** The kernel's own failure sentences, localized by the caller (`vscode.l10n`): this module never imports `vscode`. */
export interface HostNotebookLabels {
  /** The thread exited before answering. */
  stopped: string;
  /** The cell ran but no usable reply came out of the isolate. */
  noReply: string;
  /** {@link MAX_CONCURRENT_CELLS} cells are already running. */
  busy: string;
  /** The cell's reply is over `MAX_NOTEBOOK_REPLY_CHARS` (`notebookLimits.ts`). */
  tooLarge: string;
}

/** The files the kernel runs from: the thread bundle, the QuickJS `.wasm`, and the program text. */
export interface NotebookKernelFiles {
  threadFile: string;
  wasmFile: string;
  program: string;
}

/** A validated cell: the source, the frame already serialized, and its budget. */
export interface NotebookCellRequest {
  source: string;
  frameJson: string;
  timeoutMs: number;
}

const programs = new Map<string, string>();
/** Read (once) the kernel program shipped beside the extension bundle. Throws when it is missing. */
export function loadNotebookProgram(file: string): string {
  let program = programs.get(file);
  if (program === undefined) {
    program = readFileSync(file, "utf8");
    programs.set(file, program);
  }
  return program;
}

/**
 * The webview's request, validated: a string cell within {@link MAX_NOTEBOOK_SOURCE_CHARS}, a
 * `{ columns, rows }` frame whose JSON is within {@link MAX_NOTEBOOK_FRAME_CHARS}, and a budget no
 * larger than the canvas's own ({@link NOTEBOOK_CELL_TIMEOUT_MS}). Null when it is not one.
 */
export function parseNotebookRequest(raw: Record<string, unknown>): NotebookCellRequest | null {
  const frame = raw.frame as { columns?: unknown; rows?: unknown } | null | undefined;
  if (typeof raw.source !== "string" || raw.source.length > MAX_NOTEBOOK_SOURCE_CHARS) return null;
  if (!frame || !Array.isArray(frame.columns) || !Array.isArray(frame.rows)) return null;
  // Cheap counts first, so an oversized frame is refused before it is mapped or serialized.
  if (frame.rows.length > MAX_NOTEBOOK_FRAME_ROWS || frame.columns.length > MAX_NOTEBOOK_FRAME_ROWS) return null;
  let frameJson: string;
  try {
    frameJson = JSON.stringify({ columns: frame.columns.map(String), rows: frame.rows });
  } catch {
    return null;
  }
  if (frameJson.length > MAX_NOTEBOOK_FRAME_CHARS) return null;
  const asked = typeof raw.timeoutMs === "number" && Number.isFinite(raw.timeoutMs) ? raw.timeoutMs : NOTEBOOK_CELL_TIMEOUT_MS;
  return { source: raw.source, frameJson, timeoutMs: Math.min(Math.max(1, Math.floor(asked)), NOTEBOOK_CELL_TIMEOUT_MS) };
}

let inFlight = 0;

/**
 * Run one cell in a fresh sandboxed thread. Resolves — never rejects — with the kernel protocol's
 * reply; `timedOut` when the budget ran out; the `busy` refusal when {@link MAX_CONCURRENT_CELLS}
 * cells are already running.
 */
export function runHostNotebookCell(
  files: NotebookKernelFiles,
  cell: NotebookCellRequest,
  labels: HostNotebookLabels,
  seams: HostNotebookSeams = {},
): Promise<NotebookKernelReply> {
  if (inFlight >= MAX_CONCURRENT_CELLS) return Promise.resolve({ ok: false, error: labels.busy, runtimeMs: 0 });
  inFlight += 1;
  return new Promise<NotebookKernelReply>((resolve) => {
    let thread: NotebookThread;
    try {
      const options: NotebookThreadOptions = {
        workerData: {
          wasmFile: files.wasmFile, program: files.program, source: cell.source, frameJson: cell.frameJson,
          timeoutMs: cell.timeoutMs, failedLabel: labels.noReply, tooLargeLabel: labels.tooLarge,
        },
        // The thread inherits nothing it does not need: no environment (secrets live there), no flags.
        env: {},
        execArgv: [],
        resourceLimits: { maxOldGenerationSizeMb: THREAD_HEAP_MB },
      };
      thread = (seams.spawn ?? ((file, o) => new Worker(file, o) as unknown as NotebookThread))(files.threadFile, options);
    } catch (error) {
      inFlight -= 1;
      resolve({ ok: false, error: messageOf(error), runtimeMs: 0 });
      return;
    }
    let settled = false;
    const finish = (reply: NotebookKernelReply): void => {
      if (settled) return;
      settled = true;
      inFlight -= 1;
      clearTimeout(timer);
      void thread.terminate();
      resolve(reply);
    };
    // Terminate rather than ask, exactly as the web kernel does: the isolate's interrupt stops a
    // loop at the budget, and this stops everything else (start-up included, within the grace).
    const timer = setTimeout(() => finish({ ok: false, timedOut: true, runtimeMs: cell.timeoutMs }), cell.timeoutMs + NOTEBOOK_THREAD_GRACE_MS);
    thread.on("message", (reply) => finish(reply));
    // A reply that could not be deserialized never reaches `message`; without this the cell would wait for the backstop.
    thread.on("messageerror", () => finish({ ok: false, error: labels.noReply, runtimeMs: 0 }));
    thread.on("error", (error) => finish({ ok: false, error: error instanceof Error ? messageOf(error) : labels.noReply, runtimeMs: 0 }));
    thread.on("exit", () => finish({ ok: false, error: labels.stopped, runtimeMs: 0 }));
  });
}
