import { describe, expect, it } from "vitest";
import { findOnPath, type PathLookup } from "./binaryOnPath";

function lookup(platform: NodeJS.Platform, env: Record<string, string>, files: string[]): PathLookup {
  const present = new Set(files);
  return { platform, env, isFile: async (p) => present.has(p) };
}

describe("findOnPath", () => {
  it("finds a POSIX command in the first PATH directory that has it", async () => {
    const l = lookup("linux", { PATH: "/usr/local/bin:/usr/bin" }, ["/usr/bin/claude", "/usr/local/bin/claude"]);
    expect(await findOnPath("claude", l)).toBe("/usr/local/bin/claude");
  });

  it("answers undefined when no PATH directory holds the command", async () => {
    expect(await findOnPath("codex", lookup("linux", { PATH: "/usr/bin" }, []))).toBeUndefined();
  });

  it("answers undefined when PATH is unset", async () => {
    expect(await findOnPath("codex", lookup("linux", {}, ["/usr/bin/codex"]))).toBeUndefined();
  });

  it("tries each PATHEXT extension on Windows, in order", async () => {
    const l = lookup("win32", { Path: "C:\\bin;C:\\npm", PATHEXT: ".EXE;.CMD" }, ["C:\\npm\\claude.CMD", "C:\\npm\\claude.EXE"]);
    expect(await findOnPath("claude", l)).toBe("C:\\npm\\claude.EXE");
  });

  it("uses the default PATHEXT on Windows when it is unset", async () => {
    const l = lookup("win32", { PATH: "C:\\npm" }, ["C:\\npm\\kimi.CMD"]);
    expect(await findOnPath("kimi", l)).toBe("C:\\npm\\kimi.CMD");
  });

  it("does not run the extension-less script file on Windows", async () => {
    const l = lookup("win32", { PATH: "C:\\npm" }, ["C:\\npm\\gemini"]);
    expect(await findOnPath("gemini", l)).toBeUndefined();
  });

  it("checks a name that already has a known extension as written", async () => {
    const l = lookup("win32", { PATH: "C:\\npm" }, ["C:\\npm\\gemini.cmd"]);
    expect(await findOnPath("gemini.cmd", l)).toBe("C:\\npm\\gemini.cmd");
  });

  it("checks an absolute path where it points instead of searching PATH", async () => {
    const l = lookup("linux", { PATH: "/usr/bin" }, ["/opt/tools/builderforce"]);
    expect(await findOnPath("/opt/tools/builderforce", l)).toBe("/opt/tools/builderforce");
    expect(await findOnPath("/opt/missing/builderforce", l)).toBeUndefined();
  });

  it("checks an absolute Windows path with its PATHEXT extensions", async () => {
    const l = lookup("win32", { PATH: "" }, ["C:\\tools\\bf.EXE"]);
    expect(await findOnPath("C:\\tools\\bf", l)).toBe("C:\\tools\\bf.EXE");
  });
});
