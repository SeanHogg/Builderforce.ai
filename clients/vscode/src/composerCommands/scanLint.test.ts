import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  exec: vi.fn(),
}));
vi.mock("node:child_process", () => ({ execFile: state.exec }));
vi.mock("../process/consoleNode", () => ({ consoleNodePath: () => "/usr/bin/node", needsRunAsNode: () => false }));
import { ignoreGlobOf, LINT_TIMEOUT_MS, SCAN_FORMATTER_FILE, SCAN_FORMATTER_PATH, SCAN_FORMATTER_SOURCE, supportsConcurrencyFlag } from "@builderforce/composer-commands";
import { scanLint } from "./scanLint";

let root: string;
const install = (version = "9.0.0") => {
  const dir = path.join(root, "node_modules", "eslint");
  fs.mkdirSync(path.join(dir, "bin"), { recursive: true });
  fs.writeFileSync(path.join(dir, "bin", "eslint.js"), "");
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ version }));
};
/** Make the mocked execFile answer its callback. */
const answer = (error: object | null, stdout = "", stderr = "") =>
  state.exec.mockImplementation((_exe, _args, _opts, cb) => cb(error && Object.assign(new Error("Command failed: x"), error), stdout, stderr));

beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), "bf-lint-")); state.exec.mockReset(); });
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe("supportsConcurrencyFlag", () => {
  it.each([["9.33.9", false], ["9.34.0", true], ["10.0.0", true], ["9.40.1", true], ["8.57.0", false], ["garbage", false], [undefined, false]])(
    "%s -> %s", (version, expected) => expect(supportsConcurrencyFlag(version)).toBe(expected));
});

describe("ignoreGlobOf", () => {
  it("escapes glob metacharacters so Next.js folders exclude correctly", () => {
    expect(ignoreGlobOf("app/[id]/(group)/@modal")).toBe("app/\\[id\\]/\\(group\\)/\\@modal/**");
    expect(ignoreGlobOf("plain/sub")).toBe("plain/sub/**");
  });
});

describe("scanLint", () => {
  it("regression: a project with no eslint install is {kind: missing}", async () => {
    expect(await scanLint(root)).toEqual({ error: { kind: "missing" } });
    expect(state.exec).not.toHaveBeenCalled();
  });

  it("regression: a killed child is a timeout, named with its seconds", async () => {
    install();
    answer({ killed: true, signal: "SIGTERM", code: null });
    expect(await scanLint(root)).toEqual({ error: { kind: "timeout", seconds: LINT_TIMEOUT_MS / 1000 } });
  });

  it("regression: a maxBuffer overflow is a failure naming the limit, not a timeout", async () => {
    install();
    answer({ killed: true, signal: "SIGTERM", code: "ERR_CHILD_PROCESS_STDIO_MAXBUFFER" });
    expect(await scanLint(root)).toEqual({ error: { kind: "failed", detail: "ESLint output exceeded 64 MB" } });
  });

  it("regression: exit 2 with empty stderr names the exit code, never an empty failure", async () => {
    install();
    answer({ code: 2 });
    const result = await scanLint(root);
    expect(result).toMatchObject({ error: { kind: "failed" } });
    expect((result as { error: { detail: string } }).error.detail).toContain("2");
  });

  it("reads a report with violations (exit 1) and skips the cache folder and lint excludes", async () => {
    install();
    answer({ code: 1 }, JSON.stringify([{ filePath: "a.ts", messages: [{ ruleId: "r", message: "m", line: 1 }] }]));
    expect(await scanLint(root, false, [path.join(root, "sub")])).toMatchObject({ files: [{ filePath: "a.ts" }] });
    const args: string[] = state.exec.mock.calls[0]![1];
    expect(args).toEqual(expect.arrayContaining([".builderforce/**", "sub/**", "--cache", "content"]));
    expect(args).not.toContain("--concurrency");
    expect(state.exec.mock.calls[0]![2].env.ELECTRON_RUN_AS_NODE).toBeUndefined();
  });

  it("passes --concurrency auto only for an ESLint that supports it", async () => {
    install("9.34.0");
    answer(null, "[]");
    await scanLint(root);
    expect(state.exec.mock.calls[0]![1]).toEqual(expect.arrayContaining(["--concurrency", "auto"]));
  });

  it("regression: the formatter is written once under the WORKSPACE root's scratch folder, never inside a nested project", async () => {
    install();
    const nested = path.join(root, "apps", "web");
    fs.mkdirSync(nested, { recursive: true });
    answer(null, "[]");
    await scanLint(nested, false, [], root);
    await scanLint(nested, false, [], root);
    const formatter = path.join(root, SCAN_FORMATTER_PATH);
    expect(fs.readFileSync(formatter, "utf8")).toBe(SCAN_FORMATTER_SOURCE);
    expect(fs.existsSync(path.join(nested, ".builderforce", "cache", "eslint", SCAN_FORMATTER_FILE))).toBe(false);
    expect(state.exec.mock.calls[0]![1]).toContain(formatter);
  });

  it("an unreadable report is {kind: json}", async () => {
    install();
    answer(null, "not json");
    expect(await scanLint(root)).toEqual({ error: { kind: "json" } });
  });
});
