import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdirSync, mkdtempSync, promises, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { createFileModelStore } from "./modelFiles.js";
import { manifestFor, storeManifest } from "./tenantManifest.testUtil.js";
import { storedTenantRowsReader } from "./tenantSidecar.js";

/**
 * What one refresh of a 100-model store (80 GGUFs, 20 adapters over them, two files each) costs in
 * file-system calls. The path checks run on every status read, so a check added per component shows here.
 */
const sync = { readdir: 0, lstat: 0, open: 0 };
vi.mock("node:fs", async (original) => {
  const fs = await original<typeof import("node:fs")>();
  const counted = <T extends (...args: never[]) => unknown>(key: keyof typeof sync, call: T): T =>
    ((...args: Parameters<T>) => {
      sync[key] += 1;
      return call(...args);
    }) as T;
  return {
    ...fs,
    readdirSync: counted("readdir", fs.readdirSync as never),
    lstatSync: counted("lstat", fs.lstatSync as never),
    readFileSync: counted("open", fs.readFileSync as never),
  };
});

const GGUFS = 80;
const ADAPTERS = 20;
let dir = "";

function put(listing: Parameters<typeof manifestFor>[0], contents: Record<string, string>) {
  const folder = path.join(dir, "tenant", listing.id);
  mkdirSync(folder, { recursive: true });
  for (const [file, text] of Object.entries(contents)) writeFileSync(path.join(folder, file), text);
  storeManifest(dir, manifestFor(listing, contents));
}
const filesOf = (contents: Record<string, string>) => Object.entries(contents).map(([file, text]) => ({ path: file, bytes: text.length }));

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "bf-refresh-budget-"));
  const model = { "model.gguf": "WEIGHT", "tokenizer.json": "TOKS" };
  const lora = { "adapter_model.safetensors": "LORA", "adapter_config.json": '{"r":8}' };
  for (let i = 0; i < GGUFS; i++) put({ id: `m${i}`, format: "gguf", files: filesOf(model) }, model);
  for (let i = 0; i < ADAPTERS; i++) put({ id: `lora${i}`, format: "lora-adapter", adapterOf: `m${i}`, files: filesOf(lora) }, lora);
  sync.readdir = sync.lstat = sync.open = 0;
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
    const counts = { ...sync, asyncLstat: lstat.mock.calls.length, manifestReads: readFile.mock.calls.length, realpath: realpath.mock.calls.length };
    // An adapter's status checks its base too: 120 checks of 7 lstats, but one manifest read per model.
    expect(counts).toEqual({ readdir: 1, lstat: 201, open: 100, asyncLstat: 840, manifestReads: 100, realpath: 0 });
  }, 60_000);
});
