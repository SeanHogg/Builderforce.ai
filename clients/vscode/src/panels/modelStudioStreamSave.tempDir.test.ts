/**
 * A `copy` save's part files live in the Studio's OWN temp subfolder, never the shared OS temp
 * root, and no sweep there touches a plain `<name>.part` (another program's); the local commit's
 * rename goes through THE blocked-rename retry.
 */
import { existsSync, mkdtempSync, promises as fsPromises, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createStreamSaveSessions } from "./modelStudioStreamSave";

const STUDIO_TEMP = path.join(tmpdir(), "builderforce-model-studio");
const bytes = (text: string) => new TextEncoder().encode(text);

let name: string;
let dir: string;

beforeEach(() => {
  // A name no other test or program uses, so the real temp folders can be read safely.
  name = `bf-${randomUUID()}.gguf`;
  dir = mkdtempSync(path.join(tmpdir(), "bf-stream-save-retry-"));
});

afterEach(() => {
  rmSync(path.join(tmpdir(), `${name}.part`), { force: true });
  rmSync(dir, { recursive: true, force: true });
});

describe("a copy save's temp folder", () => {
  it("regression: copy parts land in the dedicated builderforce-model-studio subfolder (created on open), never the temp root", async () => {
    const saves = createStreamSaveSessions({ report: () => undefined });
    const id = await saves.open({ kind: "copy", name, commit: async () => undefined });
    expect(readdirSync(STUDIO_TEMP).filter((entry) => entry.startsWith(`${name}.part-${process.pid}-`))).toHaveLength(1);
    expect(readdirSync(tmpdir()).filter((entry) => entry.startsWith(`${name}.part`))).toEqual([]);
    await saves.close(id, true);
    expect(readdirSync(STUDIO_TEMP).filter((entry) => entry.startsWith(name))).toEqual([]);
  });

  it("regression: a plain <name>.part in the shared temp folder survives a copy save", async () => {
    const shared = path.join(tmpdir(), `${name}.part`);
    writeFileSync(shared, "another program's bytes");
    const saves = createStreamSaveSessions({ report: () => undefined });
    const id = await saves.open({ kind: "copy", name, commit: async () => undefined });
    await saves.write(id, bytes("ours"));
    expect(await saves.close(id, false)).toBe(true);
    expect(existsSync(shared)).toBe(true);
    expect(readFileSync(shared, "utf8")).toBe("another program's bytes");
  });

  it("regression: a plain <name>.part in the Studio's own temp folder is never swept either (only pid-owned orphans are)", async () => {
    const tmp = path.join(dir, "studio-tmp");
    const saves = createStreamSaveSessions({ tmpDir: tmp, report: () => undefined });
    const first = await saves.open({ kind: "copy", name: "model.gguf", commit: async () => undefined });
    await saves.close(first, true);
    writeFileSync(path.join(tmp, "model.gguf.part"), "plain");
    const second = await saves.open({ kind: "copy", name: "model.gguf", commit: async () => undefined });
    expect(readFileSync(path.join(tmp, "model.gguf.part"), "utf8")).toBe("plain");
    await saves.close(second, true);
  });
});

describe("the local commit's rename", () => {
  it("regression: a transient EPERM on win32 is retried through the shared rename retry, and the save lands", async () => {
    const sleep = vi.fn(async () => undefined);
    const saves = createStreamSaveSessions({ report: () => undefined, renameRetry: { platform: "win32", sleep } });
    const target = path.join(dir, "model.gguf");
    const id = await saves.open(target);
    await saves.write(id, bytes("weights"));
    const blocked = Object.assign(new Error("EPERM: operation not permitted, rename"), { code: "EPERM" });
    const rename = vi.spyOn(fsPromises, "rename").mockRejectedValueOnce(blocked);
    try {
      expect(await saves.close(id, false)).toBe(true);
      expect(rename).toHaveBeenCalledTimes(2);
    } finally {
      rename.mockRestore();
    }
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(readFileSync(target, "utf8")).toBe("weights");
    expect(readdirSync(dir)).toEqual(["model.gguf"]);
  });

  it("regression: a non-blocked rename refusal is not retried and fails the save", async () => {
    const sleep = vi.fn(async () => undefined);
    const saves = createStreamSaveSessions({ report: () => undefined, renameRetry: { platform: "win32", sleep } });
    const id = await saves.open(path.join(dir, "model.gguf"));
    const rename = vi.spyOn(fsPromises, "rename").mockRejectedValueOnce(Object.assign(new Error("ENOSPC"), { code: "ENOSPC" }));
    try {
      await expect(saves.close(id, false)).rejects.toThrow("ENOSPC");
    } finally {
      rename.mockRestore();
    }
    expect(sleep).not.toHaveBeenCalled();
    expect(readdirSync(dir)).toEqual([]);
  });
});
