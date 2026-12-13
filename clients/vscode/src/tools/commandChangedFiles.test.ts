import { mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const git = vi.hoisted(() => ({ outputs: [] as Array<string | undefined> }));

vi.mock("../git/gitCli", () => ({ runGitRaw: async () => git.outputs.shift() }));
vi.mock("../host/hostLog", () => ({ hostLog: () => undefined }));

const { changedBetween, withChangedFiles } = await import("./commandChangedFiles");

let root: string;
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "bf-cmd-changed-"));
  git.outputs.length = 0;
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const touch = (file: string, content: string, at: number): void => {
  writeFileSync(path.join(root, file), content);
  utimesSync(path.join(root, file), at, at);
};

describe("changedBetween", () => {
  it("names a file in only one snapshot, or whose stamp differs; never an unchanged one", () => {
    const before = new Map([["a.ts", "1"], ["same.ts", "x"], ["gone.ts", "g"]]);
    const after = new Map([["a.ts", "2"], ["same.ts", "x"], ["new.ts", "n"]]);
    expect(changedBetween(before, after)).toEqual(["a.ts", "gone.ts", "new.ts"]);
  });
});

describe("withChangedFiles", () => {
  it("regression: a command that rewrites a file reports it as changedFiles on its result", async () => {
    touch("src.ts", "one", 1000);
    git.outputs.push("", " M src.ts\n");
    const out = await withChangedFiles(root, root, async () => {
      touch("src.ts", "two", 2000);
      return JSON.stringify({ ok: true, output: "done" });
    });
    expect(JSON.parse(out)).toEqual({ ok: true, output: "done", changedFiles: ["src.ts"] });
  });

  it("regression: a file that was already dirty and is untouched by the command is not reported", async () => {
    touch("dirty.ts", "x", 1000);
    git.outputs.push(" M dirty.ts\n", " M dirty.ts\n");
    const out = await withChangedFiles(root, root, async () => JSON.stringify({ ok: true }));
    expect(JSON.parse(out)).toEqual({ ok: true });
  });

  it("regression: git that cannot answer leaves the command's result untouched", async () => {
    git.outputs.push(undefined, undefined);
    const out = await withChangedFiles(root, root, async () => "not json");
    expect(out).toBe("not json");
  });

  it("regression: a non-object result stands even when files changed", async () => {
    git.outputs.push("", "?? new.ts\n");
    touch("new.ts", "n", 1000);
    const out = await withChangedFiles(root, root, async () => "plain text");
    expect(out).toBe("plain text");
  });
});

describe("withChangedFiles, read-only commands", () => {
  it("regression: a read-only command is not bracketed by git status (no snapshot is taken)", async () => {
    git.outputs.push("", " M src.ts\n");
    const out = await withChangedFiles(root, root, async () => JSON.stringify({ ok: true }), { command: "git log --oneline" });
    expect(JSON.parse(out)).toEqual({ ok: true });
    expect(git.outputs).toHaveLength(2); // neither queued status output was consumed
  });

  it("a command that may write still takes both snapshots", async () => {
    touch("src.ts", "one", 1000);
    git.outputs.push("", " M src.ts\n");
    const out = await withChangedFiles(root, root, async () => {
      touch("src.ts", "two", 2000);
      return JSON.stringify({ ok: true });
    }, { command: "node codemod.js" });
    expect(JSON.parse(out)).toEqual({ ok: true, changedFiles: ["src.ts"] });
    expect(git.outputs).toHaveLength(0);
  });
});
