import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { promises as fsp } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { sameManifestText, TENANT_MANIFEST_SIDECAR, writeTenantManifest } from "./tenantSidecar.js";
import { manifestFor } from "./tenantManifest.testUtil.js";

/** A held-open sidecar stands when it says the SAME manifest — compared parsed, so key order does not count. */

const dirs: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const manifest = manifestFor({ id: "art1", format: "gguf", files: [{ path: "model.gguf", bytes: 6 }] }, { "model.gguf": "WEIGHT" });

/** The same object with its keys in reverse order (deeply). */
function reversedKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(reversedKeys);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).reverse().map(([k, v]) => [k, reversedKeys(v)]));
  }
  return value;
}

describe("sameManifestText", () => {
  it("the same manifest in another key order, or other whitespace, is the same", () => {
    const text = JSON.stringify(manifest);
    expect(sameManifestText(JSON.stringify(reversedKeys(manifest), null, 2), text)).toBe(true);
  });

  it("a different value is not the same", () => {
    expect(sameManifestText(JSON.stringify({ ...manifest, license: "mit" }), JSON.stringify(manifest))).toBe(false);
  });

  it("text that is not JSON is not the same, and is reported", () => {
    const report = vi.fn();
    expect(sameManifestText("{half", JSON.stringify(manifest), report)).toBe(false);
    expect(report).toHaveBeenCalledTimes(1);
  });
});

describe("writeTenantManifest over a held-open sidecar", () => {
  it("regression: the same manifest in a different key order stands (after the bounded retry)", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "bf-tsidecar-same-"));
    dirs.push(dir);
    const folder = path.join(dir, "tenant", "art1");
    mkdirSync(folder, { recursive: true });
    writeFileSync(path.join(folder, TENANT_MANIFEST_SIDECAR), JSON.stringify(reversedKeys(manifest)));
    const rename = vi.spyOn(fsp, "rename").mockRejectedValue(Object.assign(new Error("EPERM: rename"), { code: "EPERM" }));
    const sleep = vi.fn(async (_ms: number) => undefined);
    await expect(writeTenantManifest(dir, manifest, { platform: "win32", sleep })).resolves.toBeUndefined();
    expect(rename).toHaveBeenCalledTimes(5);
    expect(sleep).toHaveBeenCalledTimes(4);
    expect(readdirSync(folder)).toEqual([TENANT_MANIFEST_SIDECAR]);
  });
});
