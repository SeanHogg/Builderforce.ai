/**
 * The ONE route of the code-health fix turn (`FinishPorts.codeHealth`): the finish policy maps the run onto the stop's
 * input (written paths, rounds spent, the run's own request) on both finish paths, so no surface re-derives it.
 */
import { describe, expect, it, vi } from "vitest";
import { askCodeHealth, MAX_CODE_HEALTH_ROUNDS } from "../../src/policy/finish/codeHealth.js";
import { createFinishHook } from "../../src/policy/finish/index.js";
import { policyCtx } from "../support/policyContext.js";

const REPAIR = "Fix the duplicate in src/a.ts.";

function ctxWith(request: string) {
  const ctx = policyCtx();
  ctx.task = { ...ctx.task, request };
  ctx.state.writtenPaths = ["src/a.ts"];
  ctx.content = "Implemented the change.";
  return ctx;
}

describe("askCodeHealth", () => {
  it("is null with no port, and never touches the rounds", async () => {
    const ctx = ctxWith("do it");
    expect(await askCodeHealth(undefined, ctx, ["src/a.ts"])).toBeNull();
    expect(ctx.state.finish.codeHealthRounds).toBeUndefined();
  });

  it("maps the run onto the stop input; codeChanged is whether anything was written", async () => {
    const port = vi.fn(async () => null);
    const ctx = ctxWith("Consolidate the two parsers");
    await askCodeHealth(port, ctx, ["src/a.ts", "src/b.ts"]);
    expect(port).toHaveBeenCalledWith({ codeChanged: true, touchedFiles: ["src/a.ts", "src/b.ts"], roundsSpent: 0, task: "Consolidate the two parsers" });
    await askCodeHealth(port, ctx, []);
    expect(port).toHaveBeenLastCalledWith(expect.objectContaining({ codeChanged: false, touchedFiles: [] }));
  });

  it("reads the task from the prompt when the run carries no separate request", async () => {
    const port = vi.fn(async () => null);
    const ctx = policyCtx();
    ctx.task = { ...ctx.task, prompt: "the prompt" };
    delete ctx.task.request;
    await askCodeHealth(port, ctx, ["src/a.ts"]);
    expect(port).toHaveBeenCalledWith(expect.objectContaining({ task: "the prompt" }));
  });

  it("a prompt spends a round; a null answer does not", async () => {
    const answers: Array<string | null> = [REPAIR, null];
    const port = vi.fn(async () => answers.shift() ?? null);
    const ctx = ctxWith("x");
    expect(await askCodeHealth(port, ctx, ["src/a.ts"])).toBe(REPAIR);
    expect(ctx.state.finish.codeHealthRounds).toBe(1);
    expect(await askCodeHealth(port, ctx, ["src/a.ts"])).toBeNull();
    expect(ctx.state.finish.codeHealthRounds).toBe(1);
  });
});

describe("askCodeHealth - round cap", () => {
  it("regression: a code-health port that always nudges is asked at most MAX_CODE_HEALTH_ROUNDS times", async () => {
    const port = vi.fn(async () => REPAIR);
    const ctx = ctxWith("x");
    let nudges = 0;
    for (let i = 0; i < MAX_CODE_HEALTH_ROUNDS + 5; i++) {
      if (await askCodeHealth(port, ctx, ["src/a.ts"])) nudges++;
    }
    expect(port).toHaveBeenCalledTimes(MAX_CODE_HEALTH_ROUNDS);
    expect(nudges).toBe(MAX_CODE_HEALTH_ROUNDS);
    expect(ctx.state.finish.codeHealthRounds).toBe(MAX_CODE_HEALTH_ROUNDS);
  });
});

describe("createFinishHook - codeHealth route", () => {
  it("regression: codeHealth is asked with writtenPaths, rounds and the run task on both openWork and gate, and rounds increment", async () => {
    const port = vi.fn(async () => REPAIR);
    const hook = createFinishHook({ codeHealth: port });
    const ctx = ctxWith("Remove the second implementation of slugify");

    expect(await hook.openWork?.(ctx)).toBe(REPAIR);
    expect(port).toHaveBeenLastCalledWith({
      codeChanged: true, touchedFiles: ["src/a.ts"], roundsSpent: 0, task: "Remove the second implementation of slugify",
    });
    expect(ctx.state.finish.codeHealthRounds).toBe(1);

    expect(await hook.gate(ctx)).toBe(REPAIR);
    expect(port).toHaveBeenLastCalledWith({
      codeChanged: true, touchedFiles: ["src/a.ts"], roundsSpent: 1, task: "Remove the second implementation of slugify",
    });
    expect(ctx.state.finish.codeHealthRounds).toBe(2);
    expect(port).toHaveBeenCalledTimes(2);
  });

  it("regression: a gate that blocks first never asks code health, so no round is spent", async () => {
    const port = vi.fn(async () => REPAIR);
    const hook = createFinishHook({ codeHealth: port });
    const ctx = policyCtx();
    ctx.state.writtenPaths = ["docs/x.md"];
    ctx.content = "done";
    expect(await hook.gate(ctx)).toBeTruthy();
    expect(port).not.toHaveBeenCalled();
    expect(ctx.state.finish.codeHealthRounds).toBeUndefined();
  });
});
