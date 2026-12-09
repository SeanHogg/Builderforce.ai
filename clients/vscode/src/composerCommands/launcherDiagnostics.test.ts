import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formatLauncherError, formatLauncherLog, launcherLogSinks } from "./launcherDiagnostics";

describe("launcher diagnostics formatting", () => {
  it("tags a log line and trims trailing whitespace", () => {
    expect(formatLauncherLog("api: listening on 3000  \n")).toBe("[launcher] api: listening on 3000");
  });

  it("drops a blank log line", () => {
    expect(formatLauncherLog("  \n")).toBeUndefined();
  });

  it("formats an Error with its message and a short stack", () => {
    const error = new Error("boom");
    error.stack = "Error: boom\n    at a\n    at b";
    expect(formatLauncherError(error)).toBe("[launcher] error: boom\n  at a\n  at b");
  });

  it("formats a non-Error failure by its text", () => {
    expect(formatLauncherError("disk full")).toBe("[launcher] error: disk full");
  });
});

describe("launcherLogSinks", () => {
  it("regression: onLog and onError both write into the channel", () => {
    const written: string[] = [];
    const sinks = launcherLogSinks((line) => written.push(line));
    sinks.onLog("web: ready");
    sinks.onLog("");
    sinks.onError("report not written");
    expect(written).toEqual(["[launcher] web: ready", "[launcher] error: report not written"]);
  });

  it("regression: host.ts hands createLocalLauncher the log sinks bound to the output channel", () => {
    const host = readFileSync(new URL("./host.ts", import.meta.url), "utf8");
    expect(host).toMatch(/createLocalLauncher\(\{[^\n]*\.\.\.launcherLogSinks\(logLine\)/);
  });
});
