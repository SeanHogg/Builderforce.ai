/**
 * User requirement 2026-12-13: the extension NEVER scans or walks the workspace on its own. A scan starts only when the person opens
 * the Visualizer / Agent World and starts one there, runs `/scan`, or runs `builderforce.rescanCodebase`. Typing lag was the startup
 * scan (a 57,246-file walk) running in the background, with `builderforce.knowledge.autoIndex` already false.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createDirectorySource, directoryWalksStarted, type KnowledgeFs } from "./vscodeDirectorySource";

const root = join(__dirname, "../..");
const text = (rel: string): string => readFileSync(join(root, rel), "utf8");
const occurrences = (haystack: string, needle: string): number => haystack.split(needle).length - 1;

const enc = new TextEncoder();
const tinyFs: KnowledgeFs = {
  readDirectory: async (dir) => (dir === "/ws" ? [["a.ts", "file"]] : []),
  stat: async () => ({ mtime: 1, size: 3 }),
  readFile: async () => enc.encode("abc"),
};

describe("nothing scans on its own", () => {
  it("regression: activation, a workspace-folder change and sign-in start no scan; the only scan entry is the rescanCodebase command", () => {
    const ext = text("src/extension.ts");
    expect(ext).not.toContain("maybeScan");
    // One definition and one command registration; no `void scanWorkspaceOnRequest(` at activation, folder change or sign-in.
    expect(occurrences(ext, "scanWorkspaceOnRequest(")).toBe(2);
    expect(ext).toContain('registerCommand("builderforce.rescanCodebase", () => scanWorkspaceOnRequest(context))');
  });

  it("regression: the scheduled reviews (after a commit, nightly) are not started at activation", () => {
    expect(text("src/knowledge/knowledgeCommands.ts")).not.toContain("startReviewSchedule(");
  });

  it("regression: the autoIndex setting is gone, so no setting (default or false) indexes at startup", () => {
    expect(text("package.json")).not.toContain("knowledge.autoIndex");
    expect(text("src/knowledge/visualizerSession.ts")).not.toContain("autoIndex");
  });

  it("regression: activation plus idle makes no listing; only an explicit scan's list() starts one", async () => {
    const source = createDirectorySource({ fs: tinyFs, rootPath: "/ws", rootId: "r", title: "ws", yieldEvery: 0 });
    const before = directoryWalksStarted();
    // Building the source (what activation and opening a view do) and waiting lists nothing.
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(directoryWalksStarted()).toBe(before);
    // The explicit scan (`/scan`, the Visualizer's scan action, rescanCodebase) walks.
    for await (const _ of source.list()) { /* drain */ }
    expect(directoryWalksStarted()).toBe(before + 1);
  });

  it("regression: the Brain's grounding reads only the symbol snapshot, never a walking query", () => {
    expect(text("src/workspace/workspaceSymbols.ts")).toContain("workspaceSymbolIndex(root).indexedFilesUnder()");
  });
});
