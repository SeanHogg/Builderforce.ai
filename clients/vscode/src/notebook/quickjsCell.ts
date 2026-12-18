/**
 * One notebook cell inside a QuickJS isolate (UX-G019): the web's kernel program, unchanged, run
 * by a JavaScript engine compiled to WebAssembly. No value of the guest is ever an object of the
 * host: the guest has no `process`, `require`, `fs`, network, timers, `Error.prepareStackTrace`
 * reaching a host frame, or caller chain into the host, because none of those exist in its heap.
 *
 * ONLY STRINGS CROSS: the program, the cell and the frame (as JSON) go in as guest strings; the reply
 * comes out as one string read with `getString` after checking its guest `typeof`. The host never
 * dumps, reads a property of, or calls any guest value, and a guest exception handle is disposed
 * without being looked at.
 *
 * Budget: a QuickJS interrupt handler at the deadline (covers interpreted loops and promise-job loops —
 * pending jobs run under the same handler), a memory limit and a stack limit. The interrupt is only
 * checked between interpreted instructions, so NATIVE-heavy work — a huge `JSON.parse`/`stringify`,
 * mass allocation, parsing an enormous source — can run past the deadline; that is stopped only by
 * the host terminating the thread around this (`notebookKernelThread.ts`) at the deadline plus a grace.
 *
 * The reply is size-capped INSIDE the guest ({@link MAX_NOTEBOOK_REPLY_CHARS}) before any host copy.
 *
 * Pure: no `vscode`, no worker API — the thread and the tests call it the same way.
 */

import { readFileSync } from "node:fs";
import {
  newQuickJSWASMModuleFromVariant, newVariant, shouldInterruptAfterDeadline, type QuickJSWASMModule,
} from "quickjs-emscripten-core";
import releaseSyncVariant from "@jitl/quickjs-wasmfile-release-sync";
import type { NotebookKernelReply } from "@builderforce/creation-canvas-contract";
import { MAX_NOTEBOOK_REPLY_CHARS } from "./notebookLimits";

/** The guest's heap ceiling. */
export const NOTEBOOK_GUEST_MEMORY_BYTES = 128 * 1024 * 1024;
/** The guest's stack ceiling — deep recursion fails as a cell error, not a crash. */
const GUEST_STACK_BYTES = 1024 * 1024;

/** Installs the worker-global shape the program expects: `self`, `postMessage`, a silent `console`. */
const ADAPTER = `'use strict';
globalThis.self = globalThis;
globalThis.console = { log() {}, info() {}, warn() {}, error() {}, debug() {} };
self.postMessage = function (message) { globalThis.__bfReply = JSON.stringify(message); };`;

/** Posts the cell to the program's `onmessage`, exactly as a Worker message would arrive. */
const DRIVER = `'use strict';
(function () {
  const source = globalThis.__bfSource, frame = JSON.parse(globalThis.__bfFrame);
  delete globalThis.__bfSource; delete globalThis.__bfFrame;
  self.onmessage({ data: { source, frame } });
})();`;

/** The reply as a guest string when it is within the cap, else the empty string — measured before any host copy. */
const TAKE_REPLY = `(() => { const r = globalThis.__bfReply; return typeof r === 'string' && r.length <= ${MAX_NOTEBOOK_REPLY_CHARS} ? r : ''; })()`;
/** The reply's length as a short decimal string ('0' when there is none), to tell "too large" from "no reply". */
const REPLY_LENGTH = `(() => { const r = globalThis.__bfReply; return typeof r === 'string' ? String(r.length) : '0'; })()`;

export interface QuickJSCellInput {
  program: string;
  source: string;
  frameJson: string;
  timeoutMs: number;
  memoryBytes?: number;
}

/** What the isolate produced: the program's reply text, a timeout, or nothing usable. */
export type QuickJSCellOutcome = { kind: "reply"; json: string } | { kind: "timedOut" } | { kind: "tooLarge" } | { kind: "failed" };

/** The sentences {@link cellReply} answers with when the isolate produced no usable reply (localized by the caller). */
export interface CellReplyLabels {
  failed: string;
  tooLarge: string;
}

/** Instantiate the QuickJS engine from the shipped `.wasm` bytes (no file lookup by the loader). */
export function loadQuickJS(wasmFile: string): Promise<QuickJSWASMModule> {
  const bytes = readFileSync(wasmFile);
  const wasmBinary = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  return newQuickJSWASMModuleFromVariant(newVariant(releaseSyncVariant, { wasmBinary }));
}

export function runCellInQuickJS(QuickJS: QuickJSWASMModule, input: QuickJSCellInput): QuickJSCellOutcome {
  const deadline = Date.now() + input.timeoutMs;
  const runtime = QuickJS.newRuntime({
    interruptHandler: shouldInterruptAfterDeadline(deadline),
    memoryLimitBytes: input.memoryBytes ?? NOTEBOOK_GUEST_MEMORY_BYTES,
    maxStackSizeBytes: GUEST_STACK_BYTES,
  });
  const vm = runtime.newContext();
  const late = (): boolean => Date.now() >= deadline;
  /** Evaluate `code`; true when it completed. An exception handle is disposed unread. */
  const step = (code: string): boolean => {
    const result = vm.evalCode(code, "notebook.js", { type: "global" });
    if (result.error) {
      result.error.dispose();
      return false;
    }
    result.value.dispose();
    return true;
  };
  const setString = (name: string, value: string): void => {
    const handle = vm.newString(value);
    vm.setProp(vm.global, name, handle);
    handle.dispose();
  };
  /** Evaluate `code` that yields a guest string; that string, or null when it threw or is not a string. */
  const readString = (code: string): string | null => {
    const result = vm.evalCode(code, "notebook.js", { type: "global" });
    if (result.error) {
      result.error.dispose();
      return null;
    }
    const text = vm.typeof(result.value) === "string" ? vm.getString(result.value) : null;
    result.value.dispose();
    return text;
  };
  const run = (): QuickJSCellOutcome => {
    if (!step(ADAPTER) || !step(input.program)) return late() ? { kind: "timedOut" } : { kind: "failed" };
    setString("__bfSource", input.source);
    setString("__bfFrame", input.frameJson);
    // A driver that throws (a cell whose error cannot even be described) still leaves whatever
    // reply was posted; the program normally catches every cell error itself.
    step(DRIVER);
    const jobs = runtime.executePendingJobs(-1);
    if (jobs.error) jobs.error.dispose();
    if (late()) return { kind: "timedOut" };
    const json = readString(TAKE_REPLY);
    if (json === null) return late() ? { kind: "timedOut" } : { kind: "failed" };
    if (json) return { kind: "reply", json };
    // Empty: no reply, or one over the cap. Only its length (a short decimal string) is read to tell which.
    const length = Number(readString(REPLY_LENGTH) ?? "0");
    return length > MAX_NOTEBOOK_REPLY_CHARS ? { kind: "tooLarge" } : { kind: "failed" };
  };
  let outcome: QuickJSCellOutcome;
  try {
    outcome = run();
  } catch {
    // The engine itself failed (a WebAssembly abort: native recursion, exhausted linear memory).
    // Its text is internal, so it is never surfaced — the cell just failed, or ran out of time.
    outcome = late() ? { kind: "timedOut" } : { kind: "failed" };
  }
  // A broken engine can throw again while tearing down; that never replaces the outcome above.
  try { vm.dispose(); } catch { /* the outcome stands */ }
  try { runtime.dispose(); } catch { /* the outcome stands */ }
  return outcome;
}

/**
 * The outcome as the kernel protocol's reply. The reply text is parsed by the HOST's `JSON.parse`
 * (plain data, no getters) and only the protocol's fields are kept, type-checked.
 */
export function cellReply(outcome: QuickJSCellOutcome, timeoutMs: number, labels: CellReplyLabels): NotebookKernelReply {
  const failedLabel = labels.failed;
  if (outcome.kind === "timedOut") return { ok: false, timedOut: true, runtimeMs: timeoutMs };
  if (outcome.kind === "tooLarge") return { ok: false, error: labels.tooLarge, runtimeMs: 0 };
  if (outcome.kind === "failed") return { ok: false, error: failedLabel, runtimeMs: 0 };
  let parsed: unknown;
  try {
    parsed = JSON.parse(outcome.json);
  } catch {
    return { ok: false, error: failedLabel, runtimeMs: 0 };
  }
  const reply = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  const runtimeMs = typeof reply.runtimeMs === "number" && Number.isFinite(reply.runtimeMs) ? reply.runtimeMs : 0;
  if (reply.ok === true) return { ok: true, result: reply.result, runtimeMs };
  return { ok: false, error: typeof reply.error === "string" ? reply.error : failedLabel, runtimeMs };
}
