import { afterEach, describe, expect, it } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { tenantDir, TENANT_MANIFEST_SIDECAR, writeTenantManifest } from "./tenantSidecar.js";
import { manifestFor, NO_WAIT_RENAME_RETRY } from "./tenantManifest.testUtil.js";

/** `writeTenantManifest` writes through the store's ONE part-file convention (`partFile.ts`). */
const dirs: string[] = [];
const tempDir = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "bf-tsidecar-write-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const MANIFEST = manifestFor({ id: "base1", format: "gguf", files: [{ path: "model.gguf", bytes: 6 }] }, { "model.gguf": "WEIGHT" });

describe("writeTenantManifest", () => {
  it("regression: a crashed writer's orphan part (a dead pid) is swept; the manifest lands", async () => {
    const dir = tempDir();
    const folder = tenantDir(dir, "base1");
    mkdirSync(folder, { recursive: true });
    // pid 2^31-2 is never a live process.
    writeFileSync(path.join(folder, `${TENANT_MANIFEST_SIDECAR}.part-2147483646-deadbeef`), "{half");
    await writeTenantManifest(dir, MANIFEST);
    expect(readdirSync(folder)).toEqual([TENANT_MANIFEST_SIDECAR]);
    expect(JSON.parse(readFileSync(path.join(folder, TENANT_MANIFEST_SIDECAR), "utf8")).id).toBe("base1");
  });

  it("regression: a failed rename leaves no part file behind", async () => {
    const dir = tempDir();
    const folder = tenantDir(dir, "base1");
    // A non-empty DIRECTORY where the manifest goes: the rename onto it fails.
    mkdirSync(path.join(folder, TENANT_MANIFEST_SIDECAR, "x"), { recursive: true });
    // A rename onto a directory is refused as EPERM on Windows, so it reaches the backoff: no real wait.
    await expect(writeTenantManifest(dir, MANIFEST, NO_WAIT_RENAME_RETRY)).rejects.toThrow();
    expect(readdirSync(folder)).toEqual([TENANT_MANIFEST_SIDECAR]);
  });

  it("regression: a manifest with a negative or fractional size is refused before anything is written", async () => {
    const dir = tempDir();
    for (const bytes of [-1, 1.5]) {
      const bad = { ...MANIFEST, files: [{ ...MANIFEST.files[0]!, bytes }] };
      await expect(writeTenantManifest(dir, bad)).rejects.toThrow(/^tenant_manifest_invalid/);
    }
    expect(existsSync(tenantDir(dir, "base1"))).toBe(false);
  });
});
