import { describe, expect, it, vi } from "vitest";
import { createComposerCommandRegistry, parseComposerInput } from "@seanhogg/builderforce-brain-embedded/composerCommands";

vi.mock("vscode", () => ({
  l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d+)\}/g, (_, index: string) => String(args[Number(index)])) },
}));

import { buildComposerCommands, LOC_COMMAND_ID } from "./entries";
import { composerCommandText } from "./labels";
import { locExecutor } from "./loc";
import type { ComposerWorkspacePort } from "./workspacePort";

const summary = {
  files: 3, physicalLines: 0, codeLines: 1_000, testCodeLines: 400, godFiles: 2,
  largest: [{ path: "api/big.ts", physicalLines: 900 }], byTopDir: { api: { code: 700, test: 300 }, packages: { code: 300, test: 100 } },
};
const BASELINE = JSON.stringify({ measuredAt: "2026-12-05", commit: "41c041b2b", summary: { files: 3, codeLines: 1_100, testCodeLines: 400, godFiles: 3 } });

function deps(over: { readText?: string | undefined; measured?: object } = {}) {
  const text = composerCommandText();
  const measure = vi.fn(async () => (over.measured ?? { summary, commit: "abc", scope: ".", truncated: false, skipped: [] }) as never);
  const report = vi.fn();
  const port = {
    folders: () => [{ name: "repo", path: "/work/repo" }],
    pickFolder: async () => undefined,
    readText: async () => ("readText" in over ? over.readText : BASELINE),
  } as unknown as ComposerWorkspacePort;
  return { run: locExecutor({ port, text, measure, report }), measure, report };
}

describe("/loc entry", () => {
  const text = composerCommandText();
  const registry = createComposerCommandRegistry(
    buildComposerCommands({ hasWorkspace: true, noWorkspaceReason: "open a folder", stopLabel: "s", trustLabel: "t", externalLabel: "e", manifestMoveLabel: "m" }), text,
  );
  it("is registered with an optional path and a localized description", () => {
    expect(registry.get(LOC_COMMAND_ID)).toMatchObject({ syntax: "/loc [path]", example: "/loc api/src" });
    expect(parseComposerInput("/loc api/src", registry)).toMatchObject({ kind: "command", id: "loc", args: { path: "api/src" } });
    expect(parseComposerInput("/loc", registry)).toMatchObject({ kind: "command", id: "loc" });
    expect(text.describe("loc")).toContain("/loc");
  });

  it("is present but unavailable, with the reason, when no folder is open (never hidden)", () => {
    const none = createComposerCommandRegistry(
      buildComposerCommands({ hasWorkspace: false, noWorkspaceReason: "Open this project in the desktop app to measure it", stopLabel: "s", trustLabel: "t", externalLabel: "e", manifestMoveLabel: "m" }), text,
    );
    expect(parseComposerInput("/loc", none)).toMatchObject({ kind: "unavailable", reason: "Open this project in the desktop app to measure it" });
  });
});

describe("/loc executor", () => {
  it("shows totals, the largest files, the folder table and the change since the stored baseline, without a model", async () => {
    const { run, measure } = deps();
    const reply = await run({ path: "." });
    expect(measure).toHaveBeenCalledWith("/work/repo", ".");
    const lines = reply.kind === "text" ? reply.lines.join("\n") : "";
    expect(lines).toContain("Code: 1,000 lines · Tests: 400 lines · Files over 400 lines: 2");
    expect(lines).toContain("   900  api/big.ts");
    expect(lines).toMatch(/api\s+700\s+300/);
    expect(lines).toContain("Code −100 lines (−9.1%) · Tests 0 lines · Files over 400 lines −1");
  });

  it("measures the given scope and does not compare a subset with the whole-repo baseline", async () => {
    const { run, measure } = deps();
    const reply = await run({ path: "api/src/" });
    expect(measure).toHaveBeenCalledWith("/work/repo", "api/src");
    expect(reply.kind === "text" ? reply.lines.join("\n") : "").not.toContain("Since the baseline");
  });

  it("regression: a Windows path is measured with forward slashes and no trailing separator", async () => {
    const { run, measure } = deps();
    await run({ path: "api\\src\\" });
    expect(measure).toHaveBeenCalledWith("/work/repo", "api/src");
  });

  it("omits the comparison when no baseline is stored, and reports one that is unreadable", async () => {
    expect((await deps({ readText: undefined }).run({})).kind).toBe("text");
    const missing = await deps({ readText: undefined }).run({});
    expect(missing.kind === "text" ? missing.lines.join("\n") : "").not.toContain("Since the baseline");
    const bad = deps({ readText: "not json" });
    await bad.run({});
    expect(bad.report).toHaveBeenCalledWith(expect.stringContaining("not a code-size baseline"));
  });

  it("answers a failed measurement as an error reply", async () => {
    const reply = await deps({ measured: { error: "not a git repository" } }).run({});
    expect(reply).toEqual({ kind: "text", tone: "error", lines: ["The code could not be measured: not a git repository"] });
  });
});
