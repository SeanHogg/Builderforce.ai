import { describe, expect, it } from "vitest";
import { quoteForCmd, spawnSpec } from "./launchCommand";

describe("spawnSpec", () => {
  it("spawns a Windows .cmd through cmd.exe with a verbatim command line", () => {
    expect(spawnSpec("C:\\Program Files\\npm\\npx.cmd", ["-y", "@agentclientprotocol/codex-acp"], "win32", "C:\\Windows\\System32\\cmd.exe")).toEqual({
      file: "C:\\Windows\\System32\\cmd.exe",
      args: ["/d", "/s", "/c", '""C:\\Program Files\\npm\\npx.cmd" -y @agentclientprotocol/codex-acp"'],
      windowsVerbatimArguments: true,
    });
  });

  it("falls back to cmd.exe when ComSpec is unset, and treats .BAT the same", () => {
    expect(spawnSpec("C:\\tools\\agent.BAT", [], "win32")).toMatchObject({ file: "cmd.exe", windowsVerbatimArguments: true });
  });

  it("spawns a Windows .exe directly", () => {
    expect(spawnSpec("C:\\bin\\claude.exe", ["acp"], "win32", "cmd.exe")).toEqual({ file: "C:\\bin\\claude.exe", args: ["acp"] });
  });

  it("spawns on POSIX directly, even for a name ending .cmd", () => {
    expect(spawnSpec("/usr/bin/kimi", ["acp"], "linux")).toEqual({ file: "/usr/bin/kimi", args: ["acp"] });
    expect(spawnSpec("/opt/x.cmd", [], "darwin")).toEqual({ file: "/opt/x.cmd", args: [] });
  });
});

describe("quoteForCmd", () => {
  it("leaves a plain argument bare and quotes one with spaces or shell characters", () => {
    expect(quoteForCmd("--experimental-acp")).toBe("--experimental-acp");
    expect(quoteForCmd("a b")).toBe('"a b"');
    expect(quoteForCmd("a&b")).toBe('"a&b"');
  });

  it("refuses an argument that could escape the quoting", () => {
    expect(() => quoteForCmd('x" & calc')).toThrow();
    expect(() => quoteForCmd("%PATH%")).toThrow();
  });
});
