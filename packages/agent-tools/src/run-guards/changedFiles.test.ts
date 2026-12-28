import { describe, expect, it } from "vitest";
import { changedFilesOfCall, isDirectWriteTool, namedWritePathsOf } from "./changedFiles.js";

describe("namedWritePathsOf", () => {
  it("is the call's own path, whatever the body", () => {
    expect(namedWritePathsOf({ path: "src/a.ts" })).toEqual(["src/a.ts"]);
    expect(namedWritePathsOf({ file_path: "./src/a.ts" })).toEqual(["src/a.ts"]);
  });

  it("reads a batched edit's entries, deduplicated in call order", () => {
    expect(namedWritePathsOf({ edits: [{ path: "src/a.ts" }, { path: "src/b.ts" }, { path: "src/a.ts" }] })).toEqual(["src/a.ts", "src/b.ts"]);
  });

  it("an entry without a path takes the call's", () => {
    expect(namedWritePathsOf({ path: "src/a.ts", edits: [{ old_string: "x", new_string: "y" }] })).toEqual(["src/a.ts"]);
  });

  it("is empty for a call that names none", () => {
    expect(namedWritePathsOf({})).toEqual([]);
    expect(namedWritePathsOf(null)).toEqual([]);
    expect(namedWritePathsOf("src/a.ts")).toEqual([]);
  });

  it("regression: a malformed path names nothing, and never throws", () => {
    expect(namedWritePathsOf({ path: "   " })).toEqual([]);
    expect(namedWritePathsOf({ path: 42 })).toEqual([]);
    expect(namedWritePathsOf({ path: ["src/a.ts"] })).toEqual([]);
    expect(namedWritePathsOf({})).toEqual([]);
    expect(namedWritePathsOf(null)).toEqual([]);
    expect(namedWritePathsOf("src/a.ts")).toEqual([]);
  });

  it("regression: a blank or non-string path falls through to the next path key", () => {
    expect(namedWritePathsOf({ path: "  ", file_path: "src/b.ts" })).toEqual(["src/b.ts"]);
    expect(namedWritePathsOf({ path: 42, filePath: "src/c.ts" })).toEqual(["src/c.ts"]);
  });
});

describe("changedFilesOfCall", () => {
  it("names the file a direct writer changed, a delete included", () => {
    expect(changedFilesOfCall("write_file", { path: "src/a.ts" }, { ok: true })).toEqual(["src/a.ts"]);
    expect(changedFilesOfCall("delete_file", { path: "src/old.ts" }, { ok: true })).toEqual(["src/old.ts"]);
  });

  it("regression: reads every file of a batched edit_file, which has no top-level path", () => {
    const args = { edits: [{ path: "src/a.ts", old_string: "x", new_string: "y" }, { path: "src/b.ts", old_string: "p", new_string: "q" }] };
    expect(changedFilesOfCall("edit_file", args, { ok: true })).toEqual(["src/a.ts", "src/b.ts"]);
  });

  it("reads the files a delegation reports, trimmed and deduplicated", () => {
    expect(changedFilesOfCall("spawn_agent", { task: "t" }, { changedFiles: [" src/a.ts ", "src/a.ts", "", "src/b.ts"] })).toEqual(["src/a.ts", "src/b.ts"]);
  });

  it("reads the files a run_command reports", () => {
    expect(changedFilesOfCall("run_command", { command: "node codemod.js" }, { changedFiles: ["src/x.ts", " "] })).toEqual(["src/x.ts"]);
  });

  it("a tool that is neither a writer, a delegation nor a command earns nothing, whatever its args or result say", () => {
    expect(changedFilesOfCall("read_file", { path: "src/a.ts" }, { changedFiles: ["src/a.ts"] })).toEqual([]);
  });

  it("a host's own writers are asked through its predicate", () => {
    const writers = (tool: string) => tool === "canvas_write_build_file" || isDirectWriteTool(tool);
    expect(changedFilesOfCall("canvas_write_build_file", { path: "src/App.jsx" }, { ok: true }, writers)).toEqual(["src/App.jsx"]);
    expect(changedFilesOfCall("canvas_write_build_file", { path: "src/App.jsx" }, { ok: true })).toEqual([]);
  });

  it("joins a writer's path with nothing else when the result reports none", () => {
    expect(changedFilesOfCall("edit_file", { path: "src/a.ts" }, undefined)).toEqual(["src/a.ts"]);
  });
});
