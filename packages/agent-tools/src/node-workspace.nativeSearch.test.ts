import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { parseGitGrepLine } from "./node-text-search.js";
import { searchWorkspace } from "./node-workspace.js";

it("parses a Git grep path separately from the line number and literal punctuation in its text", () => {
  expect(parseGitGrepLine("dir/a b.ts\x007\x00const v = 'a:b';", "/ws")).toEqual({ path: "dir/a b.ts", line: 7, text: "const v = 'a:b';" });
  expect(parseGitGrepLine("bad record", "/ws")).toBeNull();
});

it("regression: a native-only identifier query in an untracked workspace uses Git when rg is unavailable and skips install trees", async () => {
  const root = await mkdtemp(join(tmpdir(), "bf-native-symbol-query-"));
  try {
    await mkdir(join(root, "node_modules"));
    await writeFile(join(root, "defs.ts"), "export function resolveThing() {}");
    await writeFile(join(root, "node_modules", "copy.ts"), "export function resolveThing() {}");
    const result = await searchWorkspace({ root, start: root, query: "resolveThing", ripgrep: null, nativeOnly: true });
    expect(result).toMatchObject({ ok: true, backend: "git", matches: [{ path: "defs.ts", line: 1 }] });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
