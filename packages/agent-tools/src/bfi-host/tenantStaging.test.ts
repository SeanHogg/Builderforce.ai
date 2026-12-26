import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdirSync, mkdtempSync, promises, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { manifestFor, NO_WAIT_RENAME_RETRY, storeArtifact } from "./tenantManifest.testUtil.js";
import { openTenantStaging } from "./tenantStaging.js";

/** The swap itself, where a store cannot reach: Windows' blocked renames, a crash, and another process. */
const OLD = { "model.gguf": "OLDGGUF", "tokenizer.json": "OLDTOK" };
const NEW = { "model.gguf": "NEWGGUF", "tokenizer.json": "NEWTOK" };
const FILES = Object.keys(NEW) as (keyof typeof NEW)[];
const MANIFEST = manifestFor({ id: "art1", format: "gguf", files: FILES.map((file) => ({ path: file, bytes: 0 })) }, NEW);

let dir = "";
let folder = "";
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "bf-staging-"));
  folder = path.join(dir, "tenant", "art1");
  storeArtifact(dir, { id: "art1", format: "gguf" }, OLD);
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

const read = (file: string): string => readFileSync(path.join(folder, file), "utf8");
/** A staging with every new file verified in it. */
async function stagedAll() {
  const staging = await openTenantStaging(dir, MANIFEST, MANIFEST.files, NO_WAIT_RENAME_RETRY);
  mkdirSync(path.join(folder, ".staged"), { recursive: true });
  staging.files.forEach((file, i) => {
    writeFileSync(file.path, NEW[FILES[i]!]);
    file.landed();
  });
  return staging;
}

describe("openTenantStaging", () => {
  it.each(["EPERM", "EBUSY", "EACCES"])("regression: weights held open (%s) refuse the swap and leave the old installation served", async (code) => {
    const staging = await stagedAll();
    const rename = promises.rename.bind(promises);
    vi.spyOn(promises, "rename").mockImplementation(async (from, to) => {
      if (String(to) === path.join(folder, "model.gguf")) throw Object.assign(new Error(code), { code });
      return rename(from, to);
    });
    const before = read("manifest.json");
    await expect(staging.publish()).rejects.toMatchObject({ code });
    await staging.close();
    expect([read("model.gguf"), read("tokenizer.json"), read("manifest.json")]).toEqual([OLD["model.gguf"], OLD["tokenizer.json"], before]);
    // Both verified files are still there to resume.
    expect(readdirSync(path.join(folder, ".staged"))).toHaveLength(2);
  });

  it("regression: a manifest that cannot be taken away leaves everything as it was", async () => {
    const staging = await stagedAll();
    vi.spyOn(promises, "rename").mockRejectedValue(Object.assign(new Error("EPERM"), { code: "EPERM" }));
    const before = read("manifest.json");
    await expect(staging.publish()).rejects.toMatchObject({ code: "EPERM" });
    expect([read("model.gguf"), read("tokenizer.json"), read("manifest.json")]).toEqual([OLD["model.gguf"], OLD["tokenizer.json"], before]);
  });

  it("regression: a staged file another process already moved into place is not a failure", async () => {
    const staging = await stagedAll();
    await promises.rename(staging.files[0]!.path, path.join(folder, "model.gguf"));
    await staging.publish();
    await staging.close();
    expect(readdirSync(folder).sort()).toEqual([...FILES, "manifest.json"].sort());
    expect([read("model.gguf"), read("tokenizer.json")]).toEqual([NEW["model.gguf"], NEW["tokenizer.json"]]);
  });

  it("regression: what a crashed swap or writer left behind is swept, and verified files are kept", async () => {
    const first = await stagedAll();
    const staging = path.join(folder, ".staged");
    const kept = first.files.map((file) => path.basename(file.path)).sort();
    writeFileSync(path.join(staging, "previous.staged"), "{}");
    // pid 2^31-2 is never a live process.
    writeFileSync(path.join(staging, `${kept[0]}.part-2147483646-deadbeef`), "HALF");
    writeFileSync(path.join(staging, `${"0".repeat(64)}.staged`), "ANOTHER VERSION");
    await openTenantStaging(dir, MANIFEST, MANIFEST.files);
    expect(readdirSync(staging).sort()).toEqual(kept);
  });
});
