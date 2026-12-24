import { afterEach, describe, expect, it } from "vitest";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { tenantCatalogRows } from "@seanhogg/builderforce-local-inference";
import { storedTenantRows, tenantDir, tenantManifestMissing, TENANT_MANIFEST_SIDECAR, writeTenantManifest } from "./tenantSidecar.js";
import { manifestFor } from "./tenantManifest.testUtil.js";

const dirs: string[] = [];
const tempDir = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "bf-tsidecar-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const LISTING = { id: "base1", format: "gguf", files: [{ path: "model.gguf", bytes: 6 }] };
const BASE = tenantCatalogRows([LISTING])[0]!;
const MANIFEST = manifestFor(LISTING, { "model.gguf": "WEIGHT" });

describe("tenantSidecar", () => {
  it("tenantDir is tenant/<artifactId> under the store", () => {
    expect(tenantDir("/store", "abc")).toBe(path.join("/store", "tenant", "abc"));
  });

  it("writeTenantManifest writes the manifest beside the files, and storedTenantRows derives the row back", async () => {
    const dir = tempDir();
    mkdirSync(tenantDir(dir, "base1"), { recursive: true });
    expect(await tenantManifestMissing(dir, "base1")).toBe(true);
    await writeTenantManifest(dir, MANIFEST);
    expect(await tenantManifestMissing(dir, "base1")).toBe(false);
    expect(storedTenantRows(dir, () => {}).map((r) => r.ref)).toEqual([BASE.ref]);
  });

  it("regression: the sidecar is manifest.json, the §2 ArtifactManifest bfi's manifest.rs parses, and no row.json", async () => {
    const dir = tempDir();
    mkdirSync(tenantDir(dir, "base1"), { recursive: true });
    await writeTenantManifest(dir, MANIFEST);
    expect(TENANT_MANIFEST_SIDECAR).toBe("manifest.json");
    const written = JSON.parse(readFileSync(path.join(tenantDir(dir, "base1"), "manifest.json"), "utf8"));
    // The fields bfi requires (id, tenantId, format, architecture, files[path, sha256, bytes], license).
    expect(written).toEqual(MANIFEST);
    expect(written).toMatchObject({ id: "base1", tenantId: 1, format: "gguf", architecture: "qwen3", license: "apache-2.0" });
    expect(written.files[0]).toMatchObject({ path: "model.gguf", bytes: 6, sha256: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(() => readFileSync(path.join(tenantDir(dir, "base1"), "row.json"))).toThrow();
  });

  it("refuses to write a manifest that escapes its folder", async () => {
    const dir = tempDir();
    mkdirSync(tenantDir(dir, "base1"), { recursive: true });
    const escaping = { ...MANIFEST, files: [{ ...MANIFEST.files[0]!, path: "../evil/model.gguf" }] };
    await expect(writeTenantManifest(dir, escaping)).rejects.toThrow(/^tenant_manifest_invalid/);
  });

  it("regression: a manifest naming another artifact's folder is reported and ignored", () => {
    const dir = tempDir();
    const folder = tenantDir(dir, "other");
    mkdirSync(folder, { recursive: true });
    writeFileSync(path.join(folder, TENANT_MANIFEST_SIDECAR), JSON.stringify(MANIFEST));
    const reported: string[] = [];
    expect(storedTenantRows(dir, (line) => reported.push(line))).toEqual([]);
    expect(reported.join("\n")).toContain("tenant model other");
  });

  it("regression: a manifest it cannot read for a reason other than absence is reported, not taken as missing", async () => {
    const dir = tempDir();
    // A directory where the manifest file should be: stat succeeds but it is not a file; reading it fails with EISDIR.
    mkdirSync(path.join(tenantDir(dir, "base1"), TENANT_MANIFEST_SIDECAR), { recursive: true });
    const reported: string[] = [];
    expect(storedTenantRows(dir, (line) => reported.push(line))).toEqual([]);
    expect(reported.join("\n")).toContain("unreadable");
    expect(await tenantManifestMissing(dir, "base1")).toBe(true);
  });

  it("regression: a folder whose name is not an artifact id is reported when it holds a manifest, as bfi refuses it", () => {
    const dir = tempDir();
    const odd = path.join(dir, "tenant", "not an id");
    mkdirSync(odd, { recursive: true });
    writeFileSync(path.join(odd, TENANT_MANIFEST_SIDECAR), JSON.stringify(MANIFEST));
    // Without a manifest it is a download in progress, or not an artifact: skipped silently.
    mkdirSync(path.join(dir, "tenant", "also odd"), { recursive: true });
    const reported: string[] = [];
    expect(storedTenantRows(dir, (line) => reported.push(line))).toEqual([]);
    expect(reported).toEqual([`[bfi] tenant folder "not an id" is not an artifact id ([A-Za-z0-9_-]+); ignored`]);
  });

  it("regression: a symlinked tenant/<id> folder is refused and reported, as bfi's path_in refuses it", () => {
    const dir = tempDir();
    const real = path.join(tempDir(), "elsewhere");
    mkdirSync(real, { recursive: true });
    writeFileSync(path.join(real, TENANT_MANIFEST_SIDECAR), JSON.stringify(MANIFEST));
    mkdirSync(path.join(dir, "tenant"), { recursive: true });
    // A junction on Windows: no symlink privilege needed, and lstat reports it as a link there too.
    symlinkSync(real, tenantDir(dir, "base1"), process.platform === "win32" ? "junction" : "dir");
    const reported: string[] = [];
    expect(storedTenantRows(dir, (line) => reported.push(line))).toEqual([]);
    expect(reported).toEqual([`[bfi] tenant folder "base1" is a symlink (an artifact folder never is one); ignored`]);
  });

  it("regression: a sidecar that is not valid UTF-8 is reported and ignored, never read through U+FFFD", () => {
    const dir = tempDir();
    mkdirSync(tenantDir(dir, "base1"), { recursive: true });
    const text = Buffer.from(JSON.stringify({ ...MANIFEST, license: "X" }));
    text[text.indexOf("\"X\"") + 1] = 0xff;
    writeFileSync(path.join(tenantDir(dir, "base1"), TENANT_MANIFEST_SIDECAR), text);
    const reported: string[] = [];
    expect(storedTenantRows(dir, (line) => reported.push(line))).toEqual([]);
    expect(reported.join("\n")).toContain("tenant model base1: manifest.json unreadable");
  });

  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)("tenantManifestMissing throws an error that is not ENOENT", async () => {
    const dir = tempDir();
    const folder = tenantDir(dir, "base1");
    mkdirSync(folder, { recursive: true });
    chmodSync(folder, 0o000);
    try {
      await expect(tenantManifestMissing(dir, "base1")).rejects.toMatchObject({ code: "EACCES" });
    } finally {
      chmodSync(folder, 0o755);
    }
  });
});
