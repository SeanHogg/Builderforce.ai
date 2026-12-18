/**
 * The notebook KERNEL — the cell the canvas never had.
 *
 * ── THE DEFECT THIS CLOSES ───────────────────────────────────────────────────────
 * The `code` kind stored `code`, `language` and `path`: text, with no execution and no
 * output field. Nothing on the board ran a line against a frame and returned a result,
 * so every analysis had to be expressible in the declarative query language or it could
 * not happen at all. The onboarding template made it vivid — it seeded a card titled
 * "Tokenizer & training notebook" with `language: 'python'` that could not execute a
 * cell. A data scientist's core motion is *write code against data and look at the
 * result*, and that motion had nowhere to happen.
 *
 * ── WHY A WORKER, AND WHY NOT `eval` ON THE PAGE ─────────────────────────────────
 * A cell is arbitrary code, frequently written by a model, so `while (true) {}` is not
 * an edge case — it is an expected input. On the main thread that is a hung tab with no
 * recovery: you cannot cooperatively cancel a loop that never yields. In a worker it is
 * a `terminate()` and a typed timeout error. The worker also gets no DOM, no cookies and
 * no `localStorage`, so a cell cannot read the session it is running inside.
 *
 * The worker is the same-origin script `NOTEBOOK_WORKER_URL` (public/workers/notebook-worker.js),
 * NOT a Blob URL (SEC-G019). A blob worker inherits the page's CSP, so compiling cells with
 * `new Function` used to force `'unsafe-eval'` into the whole site's script-src. A worker
 * loaded from an http(s) URL takes its CSP from its own script response instead (CSP3
 * "Initialize a global object's CSP list"; MDN "CSP in workers"), so that one path carries
 * `'unsafe-eval'` (public/_headers in production, next.config.js headers() in dev) and the
 * page does not. No network is reachable from inside it because `fetch`, `XMLHttpRequest` and
 * `importScripts` are deleted from its global scope before any cell runs, and its CSP is
 * `default-src 'none'` — a cell can compute, and cannot exfiltrate.
 *
 * The VS Code webview can start neither kind (UX-G019): its own origin serves no files, a
 * worker URL from the extension's resource origin is cross-origin, and a blob worker would
 * need `'unsafe-eval'` on the page. So the editor registers a {@link NotebookKernel} on the
 * canvas host port that runs this same worker program in the extension host (a QuickJS
 * isolate compiled to WebAssembly, inside a terminable worker thread) — same program, same
 * protocol, same budget; only the transport differs.
 *
 * ── WHY THE LAST EXPRESSION IS THE RESULT ────────────────────────────────────────
 * Every REPL a data scientist has ever used works this way, and the alternative — an
 * explicit `return` — is the single most common source of "my cell printed nothing".
 * The source is wrapped so a trailing expression becomes the completion value, with a
 * fall back to plain statement execution when the wrap does not parse (a cell ending in
 * a `for` loop or a function declaration is legal and has no trailing expression).
 *
 * ── WHY `js` AND NOT PYTHON ──────────────────────────────────────────────────────
 * A Python kernel means shipping a ~10MB WebAssembly runtime to every visitor of a
 * public landing canvas, which is a bundle-size and hosting decision rather than an
 * engineering one. `python` and `sql` cells are therefore ACCEPTED, stored, and refused
 * by the kernel with a message naming where they do run (a Builder workspace) — because
 * a refusal the user can act on beats a language the object cannot even express, which
 * is the same argument `CANVAS_IMAGE_ACCOUNT_GATE` makes for images.
 */

import {
  NOTEBOOK_CELL_TIMEOUT_MS, type NotebookKernelReply, type NotebookKernelRequest, type NotebookLanguage, type NotebookOutputKind,
} from '@builderforce/creation-canvas-contract';
import type { TabularSource } from './canvasTabularData';
import { getCanvasHost } from './canvasHost';

export interface NotebookCell {
  id: string;
  source: string;
}

export interface NotebookOutput {
  cellId: string;
  kind: NotebookOutputKind;
  /** Short text for the card. The full payload travels in `table`/`chart`/`value`. */
  preview: string;
  /** Present when the cell returned `{columns, rows}`. */
  table?: { columns: string[]; rows: Array<Record<string, string | number>> };
  /** Present when the cell returned `{labels, values}`. */
  chart?: { labels: string[]; values: number[] };
  /** Any other completion value, JSON-safe. */
  value?: unknown;
  error?: string;
  runtimeMs: number;
}

/** How much of a value is worth putting on a card before it stops being readable. */
const PREVIEW_LIMIT = 240;
const MAX_OUTPUT_ROWS = 200;

/**
 * The worker program: a static file under `public/`, so no bundler configuration decides
 * whether the kernel exists, and so it can be served with its own CSP. Its message
 * protocol — `{ source, frame }` in, `{ ok, result | error, runtimeMs }` out — is pinned
 * by `canvasNotebook.test.ts`, which runs the file itself.
 */
export const NOTEBOOK_WORKER_URL = '/workers/notebook-worker.js';

/** JSON-safe, bounded rendering of whatever a cell returned. */
function describe(value: unknown): string {
  if (value === undefined) return 'undefined';
  if (value === null) return 'null';
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value === 'string') return value.slice(0, PREVIEW_LIMIT);
  try {
    return JSON.stringify(value)?.slice(0, PREVIEW_LIMIT) ?? String(value);
  } catch {
    return String(value);
  }
}

/** Recognise the two shapes that become real canvas artifacts rather than printed text. */
function classify(value: unknown): Pick<NotebookOutput, 'kind' | 'table' | 'chart' | 'value'> {
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (Array.isArray(record.columns) && Array.isArray(record.rows)) {
      return {
        kind: 'table',
        table: {
          columns: record.columns.slice(0, 60).map(String),
          rows: (record.rows as Array<Record<string, string | number>>).slice(0, MAX_OUTPUT_ROWS),
        },
      };
    }
    if (Array.isArray(record.labels) && Array.isArray(record.values)) {
      return {
        kind: 'chart',
        chart: {
          labels: record.labels.slice(0, MAX_OUTPUT_ROWS).map(String),
          values: (record.values as unknown[]).slice(0, MAX_OUTPUT_ROWS).map((entry) => Number(entry) || 0),
        },
      };
    }
  }
  return { kind: 'value', value };
}

/**
 * The message a `python` or `sql` cell gets back.
 *
 * It names where the language DOES run rather than saying "unsupported", for the reason
 * the canvas image gate already records: a refusal the model cannot act on becomes an
 * invented limitation reported to the user as a fact about the product.
 */
export function unsupportedLanguageMessage(language: NotebookLanguage): string {
  return language === 'python'
    ? 'This kernel runs JavaScript in the browser, so a Python cell is stored but not executed here. Run Python in a Builder workspace (add a Builder object and choose a type), or rewrite the cell in JavaScript — `df`, `stats` and `infer` cover the profiling, quantiles, correlation and hypothesis tests most cells need.'
    : 'This kernel runs JavaScript in the browser, so a SQL cell is stored but not executed here. Query a connected warehouse with a Data source object, or rewrite the cell in JavaScript — `df.where()`, `df.groupBy()` and `stats` cover grouping and aggregation over the bound rows.';
}

/**
 * Run one cell against a frame.
 *
 * Resolves — never rejects — so one failing cell reports its error into the notebook
 * beside the others rather than aborting the run. A cell that fails is a result.
 */
export async function runNotebookCell(
  cell: NotebookCell,
  frame: TabularSource,
  language: NotebookLanguage = 'js',
  timeoutMs: number = NOTEBOOK_CELL_TIMEOUT_MS,
): Promise<NotebookOutput> {
  if (language !== 'js') {
    return { cellId: cell.id, kind: 'error', preview: unsupportedLanguageMessage(language), error: unsupportedLanguageMessage(language), runtimeMs: 0 };
  }
  // The host's kernel when one is registered (the VS Code webview, UX-G019), else the
  // page's own Worker. ONE protocol either way, so everything below is shared.
  const kernel = getCanvasHost()?.notebookKernel ?? browserWorkerKernel();
  if (!kernel) {
    return { cellId: cell.id, kind: 'error', preview: 'No kernel available in this environment.', error: 'No kernel available in this environment.', runtimeMs: 0 };
  }
  // Rows are copied across the kernel boundary (structured clone to a worker, JSON to
  // the editor host), so a cell mutating them cannot touch the canvas object they came from.
  const reply = await kernel
    .run({ source: cell.source, frame: { columns: frame.columns, rows: frame.rows } }, timeoutMs)
    .catch((error: unknown): NotebookKernelReply => ({ ok: false, error: error instanceof Error ? error.message : String(error), runtimeMs: 0 }));
  if (!reply.ok && reply.timedOut) {
    return {
      cellId: cell.id,
      kind: 'error',
      preview: `Cell stopped after ${timeoutMs} ms.`,
      error: `Cell stopped after ${timeoutMs} ms. It either loops forever or is doing more work than a canvas cell should — move heavy work to a Builder workspace.`,
      runtimeMs: timeoutMs,
    };
  }
  if (!reply.ok) return { cellId: cell.id, kind: 'error', preview: reply.error ?? 'Cell failed.', error: reply.error, runtimeMs: reply.runtimeMs };
  return { cellId: cell.id, preview: describe(reply.result), runtimeMs: reply.runtimeMs, ...classify(reply.result) };
}

/**
 * Where a cell runs. The web's kernel is {@link browserWorkerKernel}; a host whose page
 * cannot start that worker (the VS Code webview) registers its own on the canvas host
 * port (`CanvasHost.notebookKernel`). Every kernel runs the SAME program and speaks the
 * protocol in `@builderforce/creation-canvas-contract`; a kernel resolves `timedOut` when
 * it stops a cell at `timeoutMs`, and must enforce that budget itself.
 */
export interface NotebookKernel {
  run(request: NotebookKernelRequest, timeoutMs: number): Promise<NotebookKernelReply>;
}

/**
 * The page's kernel: one dedicated Worker per cell from `url`, terminated on reply or at
 * the budget. Null when this environment has no `Worker` at all.
 */
export function browserWorkerKernel(url: string = NOTEBOOK_WORKER_URL): NotebookKernel | null {
  if (typeof Worker === 'undefined') return null;
  return {
    run: (request, timeoutMs) => new Promise<NotebookKernelReply>((resolve) => {
      const worker = new Worker(url);
      let settled = false;
      const finish = (reply: NotebookKernelReply) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        worker.terminate();
        resolve(reply);
      };
      // Terminate rather than ask: a runaway loop cannot service a cooperative cancel,
      // which is the whole reason the kernel is a worker and not an `eval` on this thread.
      const timer = setTimeout(() => finish({ ok: false, timedOut: true, runtimeMs: timeoutMs }), timeoutMs);
      worker.onmessage = (event: MessageEvent) => finish(event.data as NotebookKernelReply);
      worker.onerror = (event: ErrorEvent) => finish({ ok: false, error: event.message || 'Cell failed.', runtimeMs: 0 });
      worker.postMessage(request);
    }),
  };
}

/** Run every cell in order. Sequential on purpose: cells are read top-to-bottom and a
 *  reader assumes cell three saw what cell two printed. */
export async function runNotebook(
  cells: readonly NotebookCell[],
  frame: TabularSource,
  language: NotebookLanguage = 'js',
): Promise<NotebookOutput[]> {
  const outputs: NotebookOutput[] = [];
  for (const cell of cells) outputs.push(await runNotebookCell(cell, frame, language));
  return outputs;
}
