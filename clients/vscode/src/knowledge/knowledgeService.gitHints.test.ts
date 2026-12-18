/**
 * Release run 50183571650: a rescan of a non-git folder forked `git rev-parse` on the extension host (79 ms). The walk's git hints
 * must be agent-tools `walkGitIndexHints` (no `.git` above the folder ⇒ no git starts; pinned by `walkGitIndexHints.noGit.test.ts`),
 * never the bare `gitIndexHints`, which always starts `rev-parse`. This pins the editor's wiring in `knowledgeService.ts`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(join(__dirname, "knowledgeService.ts"), "utf8");

describe("the editor's walk takes the git-less-safe hints", () => {
  it("regression: knowledgeService hands its directory source walkGitIndexHints, never the bare gitIndexHints", () => {
    expect(source).toMatch(/gitHints:\s*\(path\)\s*=>\s*walkGitIndexHints\(path\)/);
    expect(source).not.toMatch(/(?<![A-Za-z])gitIndexHints\b/);
  });
});
