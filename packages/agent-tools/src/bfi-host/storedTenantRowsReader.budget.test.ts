import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { createFileModelStore } from "./modelFiles.js";
import { manifestFor } from "./tenantManifest.testUtil.js";
import { storedTenantRowsReader, TENANT_MANIFEST_SIDECAR } from "./tenantSidecar.js";

/**
 * Deterministic fs budget of the store scan every engine probe, status and open runs. Measured
 * before the reader existed: a probe of 100 stored models opened 20 000+ sidecars and blocked the
 * worker for ~30 s, because each status call scanned the whole store again.
 */
const opened: string[] = [];
let scans = 0;
vi.mock("node:fs", async (original) => {
  const fs = await original<typeof import("node:fs")>();
  return {
    ...fs,
    readFileSync: ((...args: Parameters<typeof fs.readFileSync>) => {
      opened.push(String(args[0]));
      return fs.readFileSync(...args);
    }) as typeof fs.readFileSync,
    readdirSync: ((...args: Parameters<typeof fs.readdirSync>) => {
      scans += 1;
      return fs.readdirSync(...args);
    }) as typeof fs.readdirSync,
  };
});

const MODELS = 20;
let dir = "";
const folderOf = (id: string) => path.join(dir, "tenant", id);

/** Write a sidecar as the store does: a new file renamed into place. */
function putManifest(id: string, license = "mit") {
  const listing = { id, format: "gguf", files: [{ path: "model.gguf", bytes: 6 }] };
  mkdirSync(folderOf(id), { recursive: true });
  writeFileSync(path.join(folderOf(id), "model.gguf"), "WEIGHT");
  const part = path.join(folderOf(id), "manifest.part");
  writeFileSync(part, JSON.stringify({ ...manifestFor(listing, { "model.gguf": "WEIGHT" }), license }));
  renameSync(part, path.join(folderOf(id), TENANT_MANIFEST_SIDECAR));
}

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "bf-rows-budget-"));
  for (let i = 0; i < MODELS; i++) putManifest(`m${i}`);
  opened.length = 0;
  scans = 0;
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("storedTenantRowsReader — fs budget", () => {
  it("regression: asking every model's status in one burst is ONE scan, one open per sidecar", async () => {
    const rows = storedTenantRowsReader(dir);
    const store = createFileModelStore(dir, vi.fn(), { rows });
    await Promise.all(rows().map((row) => store.status(row.ref)));
    expect(scans).toBe(1);
    expect(opened).toHaveLength(MODELS);
  });

  it("regression: a later scan opens only the sidecar that changed", async () => {
    const rows = storedTenantRowsReader(dir);
    rows();
    await Promise.resolve();
    opened.length = 0;
    expect(rows()).toHaveLength(MODELS);
    expect(opened).toEqual([]);

    await Promise.resolve();
    putManifest("m3", "apache-2.0");
    rows();
    expect(opened).toEqual([path.join(folderOf("m3"), TENANT_MANIFEST_SIDECAR)]);
  });

  it("a model stored, or removed, after a call is seen by the next turn's call", async () => {
    const rows = storedTenantRowsReader(dir);
    rows();
    await Promise.resolve();
    putManifest("late");
    rmSync(folderOf("m0"), { recursive: true });
    const refs = rows().map((row) => row.ref);
    expect(refs.some((ref) => ref.endsWith("tenant-late"))).toBe(true);
    expect(refs.some((ref) => ref.endsWith("tenant-m0"))).toBe(false);
  });

  it("a malformed sidecar is reported on every scan, though it is parsed once", async () => {
    const lines: string[] = [];
    writeFileSync(path.join(folderOf("m1"), TENANT_MANIFEST_SIDECAR), '{"id":"other"}');
    const rows = storedTenantRowsReader(dir, (line) => lines.push(line));
    rows();
    await Promise.resolve();
    expect(rows()).toHaveLength(MODELS - 1);
    expect(lines).toHaveLength(2);
    expect(opened.filter((file) => file.includes("m1" + path.sep))).toHaveLength(1);
  });
});
