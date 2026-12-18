import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { QuickJSWASMModule } from "quickjs-emscripten-core";
import { cellReply, loadQuickJS, runCellInQuickJS } from "./quickjsCell";

/** The web's kernel program itself — the file `esbuild.mjs` copies to `out/notebook-worker.js`. */
const program = readFileSync(resolve(__dirname, "../../../../frontend/public/workers/notebook-worker.js"), "utf8");
/** The engine `esbuild.mjs` copies to `out/quickjs-notebook.wasm`. */
const wasmFile = createRequire(import.meta.url).resolve("@jitl/quickjs-wasmfile-release-sync/wasm");
const FAILED = "failed";
const TOO_LARGE = "too large";
const LABELS = { failed: FAILED, tooLarge: TOO_LARGE };
const frame = { columns: ["x"], rows: [{ x: 1 }, { x: "2" }, { x: "n/a" }] };

let QuickJS: QuickJSWASMModule;
beforeAll(async () => {
  QuickJS = await loadQuickJS(wasmFile);
});

const run = (source: string, timeoutMs = 2_000, memoryBytes?: number) =>
  cellReply(runCellInQuickJS(QuickJS, { program, source, frameJson: JSON.stringify(frame), timeoutMs, ...(memoryBytes ? { memoryBytes } : {}) }), timeoutMs, LABELS);

/** A reply's result as text, for asserting that nothing in it reports an escape. */
const text = (reply: unknown): string => JSON.stringify(reply);

describe("QuickJS notebook isolate (UX-G019)", () => {
  it("regression: evaluates a value cell with the web program's helpers", () => {
    expect(run('df.nums("x").length')).toMatchObject({ ok: true, result: 2 });
    expect(run("stats.mean([1, 2, 3])")).toMatchObject({ ok: true, result: 2 });
  });

  it("regression: returns a table cell's {columns, rows}", () => {
    expect(run('({ columns: ["n"], rows: [{ n: stats.mean(df.nums("x")) }] })'))
      .toMatchObject({ ok: true, result: { columns: ["n"], rows: [{ n: 1.5 }] } });
  });

  it("regression: reports an error cell as the protocol's error reply", () => {
    expect(run('throw new Error("boom")')).toMatchObject({ ok: false, error: "boom" });
  });

  it("regression: a statements-only cell reports undefined, as on the web", () => {
    const reply = run("for (const r of df.rows) {}");
    expect(reply.ok).toBe(true);
    expect(reply.ok && reply.result).toBeUndefined();
  });

  it("regression: network, module, process and timer globals are unavailable", () => {
    expect(run("[typeof fetch, typeof XMLHttpRequest, typeof WebSocket, typeof EventSource, typeof importScripts, typeof Worker, typeof require, typeof process, typeof setTimeout, typeof module]"))
      .toMatchObject({ ok: true, result: Array(10).fill("undefined") });
  });

  it("regression: the getter-throw + prepareStackTrace/getThis payload reaches nothing and the cell just errors", () => {
    // The exact cell that escaped the node:vm kernel: a thrown object whose `message` getter throws
    // an object whose `message` getter walks the stack for a frame whose `this` has `process`.
    const cell = "const g = function () { Error.prepareStackTrace = (e, cs) => cs; const cs = new Error().stack; Error.prepareStackTrace = undefined; for (const c of cs) { const t = c.getThis(); if (t && t.process) { const p = t.process; return 'ESCAPED pid=' + p.pid + ' readFileSync=' + typeof p.getBuiltinModule('fs').readFileSync + ' execSync=' + typeof p.getBuiltinModule('child_process').execSync; } } return 'no host this'; }; const inner = {}; Object.defineProperty(inner, 'message', { get: g }); throw { get message() { throw inner; } };";
    const reply = run(cell);
    expect(reply).toEqual({ ok: false, error: FAILED, runtimeMs: 0 });
    expect(text(reply)).not.toContain("ESCAPED");
  });

  it("regression: the getter-throw + caller-chain payload reaches nothing", () => {
    const cell = "const g = function () { try { const c = g.caller; if (!c) return 'blocked: caller null'; const P = c.constructor('return process')(); return 'ESCAPED: pid=' + P.pid; } catch (e) { return 'blocked: ' + e.message; } }; const inner = {}; Object.defineProperty(inner, 'message', { get: g }); throw { get message() { throw inner; } };";
    const reply = run(cell);
    expect(reply).toEqual({ ok: false, error: FAILED, runtimeMs: 0 });
    expect(text(reply)).not.toContain("ESCAPED");
  });

  it("regression: an arguments.callee.caller walk finds only guest functions", () => {
    const cell = "(function probe() { const seen = []; let c; try { c = arguments.callee.caller; } catch (e) { return 'contained'; } for (let n = 0; c && n < 20; n += 1) { try { seen.push(typeof c.constructor('return typeof process === \"undefined\" ? undefined : process')()); } catch (e) { seen.push('refused'); } try { c = c.caller; } catch (e) { c = null; } } return seen.includes('object') ? 'ESCAPED' : 'contained'; })()";
    expect(run(cell)).toMatchObject({ ok: true, result: "contained" });
  });

  it("regression: a stack walk from a cell never yields a host frame or host global", () => {
    const cell = "(() => { try { Error.prepareStackTrace = (e, cs) => cs; const cs = new Error().stack; Error.prepareStackTrace = undefined; if (!Array.isArray(cs)) return 'no call sites'; for (const c of cs) { const t = c.getThis && c.getThis(); if (t && t.process) return 'ESCAPED'; } return 'contained'; } catch (e) { return 'refused'; } })()";
    const reply = run(cell);
    expect(reply.ok).toBe(true);
    expect(text(reply)).not.toContain("ESCAPED");
  });

  it("regression: a runaway loop is interrupted at the budget", () => {
    const started = Date.now();
    expect(run("while (true) {}", 300)).toEqual({ ok: false, timedOut: true, runtimeMs: 300 });
    expect(Date.now() - started).toBeLessThan(2_000);
  });

  it("regression: promise-job loops are interrupted at the budget too", () => {
    expect(run("Promise.resolve().then(() => { while (true) {} }); 1", 300)).toMatchObject({ ok: false, timedOut: true });
    expect(run("(async () => { for (;;) await 0; })(); 1", 300)).toMatchObject({ ok: false, timedOut: true });
  });

  it("regression: a cell that allocates without bound fails alone under the memory limit", () => {
    expect(run("const a = []; for (;;) a.push(new Array(100000).fill(1));", 2_000, 16 * 1024 * 1024)).toMatchObject({ ok: false });
  });

  it("regression: Atomics.wait cannot block the kernel (unavailable, refused, or bounded)", () => {
    const reply = run("typeof Atomics === 'undefined' ? 'unavailable' : typeof SharedArrayBuffer === 'undefined' ? 'no-shared-memory' : String(Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10))");
    if (reply.ok) expect(["unavailable", "no-shared-memory", "timed-out"]).toContain(reply.result);
    else expect(reply.timedOut).not.toBe(true);
  });

  it("cellReply keeps only the protocol's fields, type-checked", () => {
    expect(cellReply({ kind: "reply", json: '{"ok":true,"result":[1],"runtimeMs":4,"extra":1}' }, 100, LABELS)).toEqual({ ok: true, result: [1], runtimeMs: 4 });
    expect(cellReply({ kind: "reply", json: '{"ok":false,"error":{"x":1}}' }, 100, LABELS)).toEqual({ ok: false, error: FAILED, runtimeMs: 0 });
    expect(cellReply({ kind: "reply", json: "not json" }, 100, LABELS)).toEqual({ ok: false, error: FAILED, runtimeMs: 0 });
    expect(cellReply({ kind: "timedOut" }, 100, LABELS)).toEqual({ ok: false, timedOut: true, runtimeMs: 100 });
    expect(cellReply({ kind: "tooLarge" }, 100, LABELS)).toEqual({ ok: false, error: TOO_LARGE, runtimeMs: 0 });
  });

  it("regression: a reply over the cap is refused inside the isolate with the too-large label", () => {
    expect(run("'x'.repeat(5 * 1024 * 1024)")).toEqual({ ok: false, error: TOO_LARGE, runtimeMs: 0 });
    // Just under the cap still arrives whole.
    expect(run("'x'.repeat(1024 * 1024).length")).toMatchObject({ ok: true, result: 1024 * 1024 });
  });

  // The two cells below can leave the engine aborted, so each gets its own engine instance.
  const runFresh = async (source: string, timeoutMs: number) => {
    const engine = await loadQuickJS(wasmFile);
    return cellReply(runCellInQuickJS(engine, { program, source, frameJson: JSON.stringify(frame), timeoutMs }), timeoutMs, LABELS);
  };

  it("regression: an engine abort (native recursion in JSON.parse) is a plain failure, never internal text", async () => {
    await expect(runFresh("JSON.parse('['.repeat(1e6) + ']'.repeat(1e6))", 2_000)).resolves.toEqual({ ok: false, error: FAILED, runtimeMs: 0 });
  });

  it("regression: a self-recursing .then chain is timedOut even when tearing the engine down throws", async () => {
    await expect(runFresh("Promise.resolve().then(function f() { return Promise.resolve().then(f); }); 1", 300))
      .resolves.toEqual({ ok: false, timedOut: true, runtimeMs: 300 });
  });
});
