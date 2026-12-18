/**
 * Release run 50183571650: a rescan of a non-git folder forked `git rev-parse` on the host thread (79 ms). The on-prem review's
 * walk must take agent-tools `walkGitIndexHints` (no `.git` above the folder ⇒ no git starts; pinned by
 * `walkGitIndexHints.noGit.test.ts`), never the bare `gitIndexHints`, which always starts `rev-parse`.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("./onPremKnowledge.ts", import.meta.url), "utf8");

describe("the on-prem walk takes the git-less-safe hints", () => {
  it("regression: onPremKnowledge hands its directory source walkGitIndexHints, never the bare gitIndexHints", () => {
    expect(source).toMatch(/gitHints:\s*\(path\)\s*=>\s*walkGitIndexHints\(path\)/);
    expect(source).not.toMatch(/(?<![A-Za-z])gitIndexHints\b/);
  });
});
