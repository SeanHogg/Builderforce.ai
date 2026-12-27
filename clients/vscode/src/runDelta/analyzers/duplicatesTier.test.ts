import { describe, expect, it, vi } from "vitest";
import { ANALYZER_TOOLS, type RunDelta } from "@builderforce/agent-tools/run-delta";
import type { PreparedDelta } from "../preparedPorts";
import type { PreparedAnalyzers } from "./repoAnalyzers";
import type { RunContext } from "./sideContext";

vi.mock("../../host/hostLog", () => ({ hostLog: vi.fn() }));
const session = vi.hoisted(() => ({ ctx: undefined as unknown }));
vi.mock("./sideContext", () => ({ runContextOf: async () => session.ctx }));

const { duplicatesOnOwnBudget, duplicatesResults, manifestsOf, sideTreeOf } = await import("./duplicatesTier");
const { withDuplicates } = await import("./duplicatesPort");
const { measureSession } = await import("../sessionMeasure");
const { failedTier } = await import("./l3Phase");

const SLUGIFY = [
  "export function slugify(input: string): string {",
  "  const parts = input.toLowerCase().split(/[^a-z0-9]+/);",
  "  const kept: string[] = [];",
  "  for (const part of parts) {",
  "    if (part.length === 0) continue;",
  "    kept.push(part);",
  "  }",
  "  const joined = kept.join('-');",
  "  if (joined.length > 60) return joined.slice(0, 60);",
  "  return joined;",
  "}",
  "",
].join("\n");

function contextOf(texts: Record<string, string>, over: Partial<Pick<RunContext, "universe" | "ignored">> = {}) {
  const textOf = vi.fn(async (_side: "before" | "after", rel: string) => texts[rel]);
  const ctx = { universe: Object.keys(texts), ignored: [], textOf, ...over } as unknown as RunContext;
  return { ctx, textOf };
}

describe("sideTreeOf", () => {
  it("lists git's raw universe under the dirs (no candidate filtering: that is run-delta's)", async () => {
    const { ctx } = contextOf({ "pkg/a.ts": "a", "pkg/readme.md": "r", "other/b.ts": "b" });
    const tree = sideTreeOf(ctx);
    expect(await tree.list("after", ["pkg"])).toEqual(["pkg/a.ts", "pkg/readme.md"]);
    expect(await tree.list("before", [""])).toEqual(["pkg/a.ts", "pkg/readme.md", "other/b.ts"]);
  });

  it("regression: the run's ignored folders are never listed and never read", async () => {
    const { ctx, textOf } = contextOf(
      { "packages/brain-embedded/dist/index.js": "bundle", "clients/vscode/media/webview/app.js": "bundle", "pkg/a.ts": "a" },
      { ignored: ["packages/brain-embedded/dist/", "clients/vscode/media/webview"] },
    );
    const tree = sideTreeOf(ctx);
    expect(await tree.list("after", [""])).toEqual(["pkg/a.ts"]);
    expect(await tree.read("after", "packages/brain-embedded/dist/index.js")).toBeNull();
    expect(await tree.read("before", "clients/vscode/media/webview/app.js")).toBeNull();
    expect(textOf).not.toHaveBeenCalled();
    expect(await tree.read("after", "pkg/a.ts")).toBe("a");
  });

  it("regression: the before side lists from the before tree: a copy the run git-rm-ed is there, one it created is not", async () => {
    const { ctx } = contextOf({ "pkg/a.ts": "a", "pkg/new.ts": "n" }, {});
    (ctx as { beforeUniverse?: string[] }).beforeUniverse = ["pkg/a.ts", "pkg/removed.ts"];
    const tree = sideTreeOf(ctx);
    expect(await tree.list("before", ["pkg"])).toEqual(["pkg/a.ts", "pkg/removed.ts"]);
    expect(await tree.list("after", ["pkg"])).toEqual(["pkg/a.ts", "pkg/new.ts"]);
  });

  it("a working tree git could not list is an error, never an empty tree", async () => {
    const { ctx } = contextOf({}, { universe: undefined });
    await expect(sideTreeOf(ctx).list("after", [""])).rejects.toThrow(/git could not list/);
  });

  it("a file absent on a side reads null", async () => {
    const { ctx } = contextOf({ "pkg/a.ts": "a" });
    expect(await sideTreeOf(ctx).read("before", "pkg/new.ts")).toBeNull();
  });
});

describe("manifestsOf", () => {
  it("is the package.json paths of the universe", () => {
    expect(manifestsOf(["package.json", "a/package.json", "a/src/x.ts", "a/notpackage.json"])).toEqual(["package.json", "a/package.json"]);
    expect(manifestsOf(undefined)).toEqual([]);
  });
});

describe("duplicatesResults", () => {
  it("measures both sides over the changed file's package: a surviving copy is a finding after, none before", async () => {
    const { ctx } = contextOf({ "pkg/package.json": "{}", "pkg/src/a.ts": SLUGIFY, "pkg/src/b.ts": SLUGIFY });
    const before = vi.fn(async (side: "before" | "after", rel: string) => (side === "before" && rel === "pkg/src/b.ts" ? undefined : ({ "pkg/package.json": "{}", "pkg/src/a.ts": SLUGIFY, "pkg/src/b.ts": SLUGIFY } as Record<string, string>)[rel]));
    ctx.textOf = before;
    const { before: b, after: a } = await duplicatesResults(ctx, ["pkg/src/b.ts"], new AbortController().signal);
    expect(b.status).toBe("ok");
    expect(b.findings).toEqual([]);
    expect(a.status).toBe("ok");
    expect(a.findings.length).toBeGreaterThan(0);
  });

  it("never reads outside the changed file's scope", async () => {
    const { ctx, textOf } = contextOf({ "pkg/package.json": "{}", "pkg/src/a.ts": SLUGIFY, "other/package.json": "{}", "other/src/c.ts": SLUGIFY });
    await duplicatesResults(ctx, ["pkg/src/a.ts"], new AbortController().signal);
    expect(textOf.mock.calls.map((c) => c[1]).filter((p) => p.startsWith("other/"))).toEqual([]);
  });
});

describe("duplicatesOnOwnBudget", () => {
  const tree = { "pkg/package.json": "{}", "pkg/src/a.ts": SLUGIFY, "pkg/src/b.ts": SLUGIFY };

  it("regression: a session measurement that runs past its budget still gets a duplicates result", async () => {
    const { ctx } = contextOf(tree);
    session.ctx = ctx;
    const prepared = { input: { files: [{ path: "pkg/src/a.ts", attribution: "in-run" }] }, texts: { before: [], after: [] } } as unknown as PreparedDelta;
    // The L3 tools never finish: they settle (rejected, like the queue wait) only when the session budget aborts them.
    const slowTools = (_root: string, _p: PreparedDelta, signal: AbortSignal) =>
      new Promise<PreparedAnalyzers>((_resolve, reject) => signal.addEventListener("abort", () => reject(new Error("session_delta_aborted"))));
    const compute = vi.fn(async (p: PreparedDelta) => ({ runId: p.analyzers ? "final" : "static" }) as unknown as RunDelta);
    const onError = vi.fn();
    const out = await measureSession("/r", prepared, { compute, analyze: withDuplicates(slowTools, onError), onError }, { budgetMs: 5 });
    expect(out.runId).toBe("final");
    const merged = compute.mock.calls[1]![0].analyzers!;
    const dup = merged.after.find((r) => r.tool === ANALYZER_TOOLS.duplicates)!;
    expect(dup.status).toBe("ok");
    expect(dup.findings.length).toBeGreaterThan(0);
    const others = merged.after.filter((r) => r.tool !== ANALYZER_TOOLS.duplicates);
    expect(others.length).toBe(failedTier("timeout").after.length - 1);
    expect(others.every((r) => r.status === "failed" && r.reason === "timeout")).toBe(true);
  });

  it("an explicit cancel of the run still stops it: a failed result, never zero findings", async () => {
    const { ctx } = contextOf(tree);
    const caller = new AbortController();
    caller.abort(new Error("run cancelled"));
    const { before, after } = await duplicatesOnOwnBudget(ctx, ["pkg/src/a.ts"], caller.signal);
    expect(before.status).toBe("failed");
    expect(after.status).toBe("failed");
  });

  it("its own budget bounds it: an exhausted budget is a failed (timeout) result", async () => {
    const { ctx } = contextOf(tree);
    (ctx as { textOf: RunContext["textOf"] }).textOf = async (_side, rel) => {
      await new Promise((resolve) => setTimeout(resolve, 15));
      return (tree as Record<string, string>)[rel];
    };
    const { after } = await duplicatesOnOwnBudget(ctx, ["pkg/src/a.ts"], new AbortController().signal, 1);
    expect(after).toMatchObject({ status: "failed", reason: "timeout" });
  });
});
