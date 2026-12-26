import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CONFIG_DIR } from "../utils.js";
import {
  prepareInstallTargetDir,
  resolveInstallBaseDir,
  resolveNamedInstallDir,
  validateInstallName,
} from "./install-target.js";

describe("install target", () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "builderforce-install-target-"));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("uses each kind's own folder by default", () => {
    expect(resolveInstallBaseDir("hook")).toBe(path.join(CONFIG_DIR, "hooks"));
    expect(resolveInstallBaseDir("plugin")).toBe(path.join(CONFIG_DIR, "extensions"));
    expect(resolveInstallBaseDir("hook", tmpDir)).toBe(path.resolve(tmpDir));
  });

  it("names the kind in every rejection", () => {
    expect(validateInstallName("hook", "")).toBe("invalid hook name: missing");
    expect(validateInstallName("plugin", "..")).toBe(
      "invalid plugin name: reserved path segment",
    );
    expect(validateInstallName("plugin", "a/b")).toBe(
      "invalid plugin name: path separators not allowed",
    );
    expect(validateInstallName("hook", "a\\b")).toBe(
      "invalid hook name: path separators not allowed",
    );
    expect(validateInstallName("hook", "ok")).toBeNull();
  });

  it("resolves a valid name and throws on an invalid one", () => {
    expect(resolveNamedInstallDir("plugin", "demo", tmpDir)).toBe(path.join(tmpDir, "demo"));
    expect(() => resolveNamedInstallDir("hook", "../x", tmpDir)).toThrow(
      "invalid hook name: path separators not allowed",
    );
  });

  it("creates the base folder but not the target", async () => {
    const base = path.join(tmpDir, "nested", "base");
    const result = await prepareInstallTargetDir("plugin", "demo", base);
    expect(result).toEqual({ ok: true, path: path.join(base, "demo") });
    expect((await fs.stat(base)).isDirectory()).toBe(true);
    await expect(fs.stat(path.join(base, "demo"))).rejects.toThrow();
  });

  it("reports a name that escapes the base folder", async () => {
    expect(await prepareInstallTargetDir("hook", "..", tmpDir)).toEqual({
      ok: false,
      error: "invalid hook name: path traversal detected",
    });
  });
});
