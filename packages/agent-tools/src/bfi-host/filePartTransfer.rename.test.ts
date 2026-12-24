import { afterEach, describe, expect, it, vi } from "vitest";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { promises as fsp } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { transferPart } from "./filePartTransfer.js";
import { manifestFor, NO_WAIT_RENAME_RETRY, sha256Hex } from "./tenantManifest.testUtil.js";
import { TENANT_MANIFEST_SIDECAR, writeTenantManifest } from "./tenantSidecar.js";

/**
 * A rename over a target another process holds open (Windows EPERM / EBUSY / EACCES — an engine
 * serving the weights): the copy already there stands when it verifies against the same
 * expectation, and the refusal propagates when it does not. Either way no part file remains.
 */

const dirs: string[] = [];
const tempDir = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "bf-rename-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const errno = (code: string): NodeJS.ErrnoException => Object.assign(new Error(`${code}: operation not permitted, rename`), { code });

/** `rename` refused with `code`, after `leave(target)` put what the other process holds there. */
function renameBlocked(code: string, leave: (from: string, target: string) => void): void {
  vi.spyOn(fsp, "rename").mockImplementation(async (from, to) => {
    leave(String(from), String(to));
    throw errno(code);
  });
}

const ENTRY = { path: "model.gguf", sha256: sha256Hex("WEIGHT"), bytes: 6, digestAlg: "sha256" as const };
const part = (target: string) => ({
  target,
  fetch: async () => new Response("WEIGHT", { headers: { "content-length": "6" } }),
  fallbackBytes: 0,
});

const leftovers = (dir: string): string[] => readdirSync(dir).filter((name) => name.includes(".part"));

describe("transferPart over a held-open target", () => {
  it.each(["EPERM", "EBUSY", "EACCES"])("regression: %s with a verified copy already there resolves and drops the part", async (code) => {
    const dir = tempDir();
    const target = path.join(dir, "model.gguf");
    renameBlocked(code, (from, to) => copyFileSync(from, to));
    await expect(transferPart(part(target), () => {}, undefined, { entry: ENTRY }, NO_WAIT_RENAME_RETRY)).resolves.toBe(6);
    expect(readFileSync(target, "utf8")).toBe("WEIGHT");
    expect(leftovers(dir)).toEqual([]);
  });

  it("regression: EPERM with a copy that does not verify is rethrown, and the part is dropped", async () => {
    const dir = tempDir();
    const target = path.join(dir, "model.gguf");
    renameBlocked("EPERM", (_from, to) => writeFileSync(to, "WRONG!"));
    await expect(transferPart(part(target), () => {}, undefined, { entry: ENTRY }, NO_WAIT_RENAME_RETRY)).rejects.toMatchObject({ code: "EPERM" });
    expect(leftovers(dir)).toEqual([]);
  });

  it("regression: another rename failure (ENOSPC) is rethrown without a check", async () => {
    const dir = tempDir();
    const target = path.join(dir, "model.gguf");
    renameBlocked("ENOSPC", (from, to) => copyFileSync(from, to));
    await expect(transferPart(part(target), () => {}, undefined, { entry: ENTRY }, NO_WAIT_RENAME_RETRY)).rejects.toMatchObject({ code: "ENOSPC" });
  });
});

describe("transferPart releases what it opened", () => {
  it("regression: the digest source is resolved before the fetch — a failing hub lookup never opens a body", async () => {
    const fetch = vi.fn(async () => new Response("WEIGHT"));
    const lookup = vi.fn(async () => {
      throw new Error("hub_tree_failed");
    });
    const target = path.join(tempDir(), "model.gguf");
    await expect(
      transferPart({ target, fetch, fallbackBytes: 6, hubFile: { repo: "o/r", path: "model.gguf" } }, () => {}, undefined, { hubDigests: lookup }),
    ).rejects.toThrow("hub_tree_failed");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("regression: a failed response's body is cancelled", async () => {
    const cancel = vi.fn(async () => {});
    const body = new ReadableStream<Uint8Array>({ cancel });
    const target = path.join(tempDir(), "model.gguf");
    await expect(
      transferPart({ target, fetch: async () => new Response(body, { status: 503 }), fallbackBytes: 0 }, () => {}, undefined, { entry: ENTRY }),
    ).rejects.toThrow("download_failed: HTTP 503");
    expect(cancel).toHaveBeenCalled();
  });
});

describe("writeTenantManifest over a held-open sidecar", () => {
  const manifest = manifestFor({ id: "art1", format: "gguf", files: [{ path: "model.gguf", bytes: 6 }] }, { "model.gguf": "WEIGHT" });
  const sidecarDir = (): { dir: string; sidecar: string } => {
    const dir = tempDir();
    mkdirSync(path.join(dir, "tenant", "art1"), { recursive: true });
    return { dir, sidecar: path.join(dir, "tenant", "art1", TENANT_MANIFEST_SIDECAR) };
  };

  it("regression: EPERM with the same manifest already there resolves", async () => {
    const { dir, sidecar } = sidecarDir();
    writeFileSync(sidecar, JSON.stringify(manifest));
    renameBlocked("EPERM", () => {});
    await expect(writeTenantManifest(dir, manifest, NO_WAIT_RENAME_RETRY)).resolves.toBeUndefined();
    expect(leftovers(path.dirname(sidecar))).toEqual([]);
  });

  it("regression: EPERM with a different (or no) manifest there is rethrown", async () => {
    const { dir, sidecar } = sidecarDir();
    writeFileSync(sidecar, JSON.stringify({ ...manifest, license: "mit" }));
    renameBlocked("EPERM", () => {});
    await expect(writeTenantManifest(dir, manifest, NO_WAIT_RENAME_RETRY)).rejects.toMatchObject({ code: "EPERM" });
    rmSync(sidecar);
    await expect(writeTenantManifest(dir, manifest, NO_WAIT_RENAME_RETRY)).rejects.toMatchObject({ code: "EPERM" });
    expect(existsSync(sidecar)).toBe(false);
    expect(leftovers(path.dirname(sidecar))).toEqual([]);
  });
});
