import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { openRun, type ModelCompletion, type RunPorts } from "../../src/index.js";
import { freshState, planOpeningWork } from "../../src/runState.js";
import { improvementBlock, improvementSection, observeImprovement } from "../../src/policy/verify/improvement.js";
import { policyCtx, schemas, TEST_POLICY, TEST_TASK } from "../support/policyContext.js";

const task = { ...TEST_TASK, prompt: "/improve search latency" };
const args = { command: "node bench.mjs", fresh: true };
const metrics = (n: number) => ({ ok: true, exitCode: 0, stdout: "BF_METRICS " + JSON.stringify({ operations: [n] }) });
const call = (id: string, name: string, args: Record<string, unknown>): ModelCompletion =>
  ({ content: "", toolCalls: [{ id, name, arguments: JSON.stringify(args) }] });

async function drive(script: ModelCompletion[], closed: boolean, cwd?: string) {
  const executed: string[] = [];
  let edits = 0;
  const prompts: string[] = [];
  const ports: RunPorts = {
    model: { complete: async req => { prompts.push(JSON.stringify(req.messages)); return script.shift() ?? { content: "All done" }; } },
    capabilities: { capabilities: new Set(["static-check"]) },
    store: { load: () => undefined, save: () => undefined },
    events: { emit: () => undefined },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    platform: {
      closed, verbatimText: true,
      binds: name => ["read_file", "write_file", "run_command"].includes(name),
      schemas: () => schemas(["write_file", "run_command", "read_file"]),
      selection: { query: "", limit: 50, required: new Set<string>() },
      execute: async (name, input) => {
        executed.push(name);
        if (cwd) {
          const path = join(cwd, "search.cjs");
          if (name === "read_file") return { data: { path: "search.js", content: readFileSync(path, "utf8") } };
          if (name === "write_file") {
            writeFileSync(path, String(input.content));
            return { data: { ok: true } };
          }
          const file = input.command === args.command ? "bench.mjs" : "scripts/check-search.cjs";
          expect(input.command).toBe("node " + file);
          return { data: { exitCode: 0, stdout: execFileSync(process.execPath, [file], { cwd, encoding: "utf8" }) } };
        }
        if (name === "read_file") return { data: { ok: true, path: "search.ts", content: "const has = (a, x) => a.includes(x)" } };
        if (name === "write_file") edits++;
        return { data: input.command === args.command ? metrics(edits ? 100 : 10000) : { ok: true, exitCode: 0 } };
      },
    },
  };
  const outcome = await openRun({ task, policy: { ...TEST_POLICY, budgets: { steps: 9 } }, ports });
  return { executed, outcome, prompts };
}

const analyze = (source: string) => call("analysis", "analyze_run_efficiency", { performance: { source, path: "search.js" } });
const edit = call("write", "write_file", { path: "search.ts", content: "const has = (a, x) => a.has(x)" });
const baseline = call("bench", "run_command", args);
const check = call("test", "run_command", { command: "npm test" });

describe("/improve shared run", () => {
  it.each([true, false])("runs a baseline, write, matching benchmark and test on a closed=%s host", async closed => {
    const { outcome, executed, prompts } = await drive([
      call("read", "read_file", { path: "search.ts" }), baseline, ...(closed ? [] : [analyze("const has = (a, x) => a.includes(x)")]), edit, call("again", "run_command", args), check, { content: "Measured 100 operations." },
    ], closed);
    expect(executed).toEqual(["read_file", "run_command", "write_file", "run_command", "run_command"]);
    expect(prompts[0]).toContain("BF_METRICS");
    expect(prompts[1]).toContain("Static review");
    expect(outcome.state.improvement?.comparison?.rows[0]).toEqual({ name: "operations", before: 10000, after: 100 });
    if (!closed) expect(outcome.state.improvement?.analysis).toBe("completed");
    expect(outcome.kind).toBe("finished");
  });
  it("requires actual analysis when the registered analyzer is offered", async () => {
    const { outcome, executed } = await drive([baseline, edit, { content: "I analyzed it." }], false);
    expect(outcome.state.improvement?.analysis).toBe("required");
    expect(executed).toEqual(["run_command"]);
    expect(outcome.kind).not.toBe("finished");
  });
  it("blocks writes before the baseline and rejects prose as evidence", async () => {
    const { outcome, executed } = await drive([edit, { content: "BF_METRICS {\"operations\":[1]}" }], true);
    expect(executed).toEqual([]);
    expect(outcome.kind).not.toBe("finished");
  });
  it("keeps normal requests, escapes and pasted contextual mentions out of improvement mode", () => {
    for (const prompt of ["fix this", "//improve search", "/improvement x", "/improve", "explain /improve search"]) {
      const state = freshState(TEST_POLICY);
      planOpeningWork(state, { ...task, prompt });
      expect(improvementSection(state)).toBeUndefined();
    }
  });
  it("rejects a changed scope, a regression, or stale checks and keeps checkpoints immutable", async () => {
    const ctx = policyCtx();
    planOpeningWork(ctx.state, task);
    const shell = (n: number, cwd = ".") => observeImprovement(ctx, { name: "run_command", id: "b", args: { ...args, cwd } }, metrics(n), undefined, true);
    await shell(10);
    const saved = ctx.state.improvement;
    const write = () => observeImprovement(ctx, { name: "edit_file", id: "w", args: {} }, {}, undefined, true);
    await write();
    await shell(1, "other");
    expect(ctx.state.improvement?.comparison).toBeUndefined();
    await shell(12);
    expect(improvementBlock(ctx.state)).toContain("regression");
    await write();
    await shell(5);
    expect(improvementBlock(ctx.state)).toContain("correctness");
    const testCall = { name: "run_command", id: "c", args: { command: "npm test" } };
    await observeImprovement(ctx, testCall, { exitCode: 1 }, undefined, false);
    await observeImprovement(ctx, { name: "run_checks", id: "c", args: {} }, { ran: true, ok: true }, undefined, true);
    expect(improvementBlock(ctx.state)).toContain("correctness");
    await observeImprovement(ctx, testCall, { exitCode: 0 }, undefined, true);
    expect(improvementBlock(ctx.state)).toBeNull();
    await write();
    expect(improvementBlock(ctx.state)).not.toBeNull();
    expect(saved?.changed).toBeUndefined();
    expect(JSON.stringify(saved)).not.toContain("bench.mjs");
  });
});

it("refuses malformed, stale and incomplete metrics and a lower median with a slower tail", async () => {
  const ctx = policyCtx();
  planOpeningWork(ctx.state, task);
  const run = (data: object, command = args.command) =>
    observeImprovement(ctx, { name: "run_command", id: "b", args: { command } }, data, {}, true);
  const times = (...latencyMs: number[]) => ({ exitCode: 0, output: "BF_METRICS " + JSON.stringify({ latencyMs }) });
  for (const invalid of [{ cached: true }, { truncated: true }, { timedOut: true }, { background: true },
    { exitCode: 1 }, { stdout: "BF_METRICS {" }, { stdout: "BF_METRICS {}" }]) {
    await run({ ...metrics(10), ...invalid });
  }
  await run(metrics(10), "echo fake");
  await run(times(1, 2, 3));
  expect(ctx.state.improvement?.baseline).toBeUndefined();
  await run(times(10, 10, 10, 10, 10));
  await observeImprovement(ctx, { name: "edit_file", id: "w", args: {} }, {}, undefined, true);
  await run(times(1, 1, 1, 1, 50));
  expect(improvementBlock(ctx.state)).toContain("regression");
});

it("measures actual lookups through a foreground command and verifies equivalent results", async () => {
  const cwd = mkdtempSync(join(tmpdir(), "bf-improve-"));
  try {
    const original = "module.exports = (a, x, probe) => a.some(v => { probe(); return v === x })";
    const replacement = "module.exports = (a, x, probe) => { probe(); return a[x] === x && x !== undefined }";
    writeFileSync(join(cwd, "search.cjs"), original);
    writeFileSync(join(cwd, "bench.mjs"), `
      import has from "./search.cjs";
      const a = Array.from({ length: 1000 }, (_, i) => i);
      let probes = 0;
      for (const x of a) if (!has(a, x, () => probes++)) throw Error("missing");
      console.log("BF_METRICS " + JSON.stringify({ operations: [probes] }));
    `);
    mkdirSync(join(cwd, "scripts"));
    writeFileSync(join(cwd, "scripts/check-search.cjs"), `
      const has = require("../search.cjs");
      for (const size of [0, 10, 100, 1000]) {
        const a = Array.from({ length: size }, (_, i) => i);
        for (let i = -1; i <= size; i++) require("node:assert").strictEqual(has(a,i,()=>{}), a.includes(i));
      }
    `);
    const { outcome } = await drive([
      call("read", "read_file", { path: "search.cjs" }), analyze(original), baseline,
      call("change", "write_file", { path: "search.cjs", content: replacement }),
      call("rerun", "run_command", args), call("test", "run_command", { command: "node scripts/check-search.cjs" }),
      { content: "Verified lookup results for dense zero-based integer sequences." },
    ], false, cwd);
    expect(outcome.state.improvement?.analysis).toBe("completed");
    expect(outcome.state.improvement?.comparison?.rows[0]).toEqual({ name: "operations", before: 500500, after: 1000 });
    expect(outcome.kind).toBe("finished");
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
