import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, promises, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { resetSyncCalls, syncCalls } from "./fsCalls.testUtil.js";
import { createFileModelStore } from "./modelFiles.js";
import { storeModels } from "./tenantManifest.testUtil.js";
import { storedTenantRowsReader } from "./tenantSidecar.js";

/**
 * What one refresh of a 100-model store (80 GGUFs, 20 adapters over them, two files each) costs in
 * file-system calls. The path checks run on every status read, so a check added per component shows here.
 */
vi.mock("node:fs", async (original) => (await import("./fsCalls.testUtil.js")).countedFs(await original()));

const GGUFS = 80;
const ADAPTERS = 20;
let dir = "";

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "bf-refresh-budget-"));
  storeModels(dir, GGUFS, ADAPTERS);
  resetSyncCalls();
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

describe("a 100-model refresh — fs budget", () => {
  it("regression: one scan, two sync lstats per folder, and no more async lstats than the path checks need", async () => {
    const lstat = vi.spyOn(promises, "lstat");
    const realpath = vi.spyOn(promises, "realpath");
    const readFile = vi.spyOn(promises, "readFile");
    const rows = storedTenantRowsReader(dir);
    const store = createFileModelStore(dir, vi.fn(), { rows });
    const states = await Promise.all(rows().map((row) => store.status(row.ref)));
    expect(states.filter((state) => state === "ready")).toHaveLength(GGUFS + ADAPTERS);
    const counts = { ...syncCalls, asyncLstat: lstat.mock.calls.length, manifestReads: readFile.mock.calls.length, realpath: realpath.mock.calls.length };
    // An adapter's status still checks its base: `m0` is checked for itself and for `lora0`, `m79` only for itself.
    const checks = (id: string) => lstat.mock.calls.filter(([target]) => target === path.join(dir, "tenant", id, "manifest.json")).length;
    expect([checks("m0"), checks("m79"), checks("lora0")]).toEqual([2, 1, 1]);
    // So 120 checks of 7 lstats; the two concurrent checks of one unchanged manifest share its read.
    expect(counts).toEqual({ readdir: 1, lstat: 201, open: 100, asyncLstat: 840, manifestReads: 100, realpath: 0 });
  }, 60_000);
});
