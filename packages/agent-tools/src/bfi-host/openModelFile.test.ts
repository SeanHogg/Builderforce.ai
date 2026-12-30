import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { tenantCatalogRows } from "@seanhogg/builderforce-local-inference";
import { createFileModelStore, withModelFileOverride } from "./modelFiles.js";
import { fileStamp, openModelFile, sizeOf } from "./openModelFile.js";
import { storeArtifact } from "./tenantManifest.testUtil.js";

/** The path a store hands out beside the stream, which a native engine reads a model's weights from. */

const REF = "local/bfi/bonsai-1.7b-q1_0";
const dirs: string[] = [];
const tempDir = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "bf-open-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("openModelFile", () => {
  it("regression: gives the file's absolute path beside its bytes, also for a relative one", async () => {
    const file = path.join(tempDir(), "model.gguf");
    writeFileSync(file, "WEIGHT");
    const relative = path.relative(process.cwd(), file);
    const opened = await openModelFile(REF, relative);
    expect(opened.path).toBe(path.resolve(relative));
    expect(path.isAbsolute(opened.path!)).toBe(true);
    expect(opened.bytes).toBe(6);
    expect(await new Response(opened.stream).text()).toBe("WEIGHT");
  });

  it("refuses a file that is not there, by the model's ref", async () => {
    await expect(openModelFile(REF, path.join(tempDir(), "none.gguf"))).rejects.toThrow(`model_not_downloaded: ${REF}`);
  });
});

describe("sizeOf and fileStamp", () => {
  it("say nothing of a file that is only missing", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const none = path.join(tempDir(), "none.gguf");
    expect(await sizeOf(none)).toBe(0);
    expect(fileStamp(none)).toBeUndefined();
    expect(error).not.toHaveBeenCalled();
  });

  it("regression: report a file that cannot be read, and take it as absent", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    // No file system takes a NUL in a path: a failure that is not "missing".
    const unreadable = "model\0.gguf";
    expect(await sizeOf(unreadable)).toBe(0);
    expect(fileStamp(unreadable)).toBeUndefined();
    expect(error).toHaveBeenCalledTimes(2);
    expect(error.mock.calls[0]![0]).toContain("could not be read");
  });
});

describe("the stores that open a model file", () => {
  it("regression: a file given in place of the store's own opens with its path", async () => {
    const dir = tempDir();
    const file = path.join(dir, "mine.gguf");
    writeFileSync(file, "WEIGHT");
    const opened = await withModelFileOverride(createFileModelStore(dir, vi.fn()), file).open(REF);
    expect(opened.path).toBe(path.resolve(file));
    await opened.stream.cancel();
  });

  it("regression: a tenant model opens with its file's path, and an adapter with its BASE's", async () => {
    const dir = tempDir();
    const base = { id: "base1", format: "gguf", architecture: "qwen3" };
    const lora = { id: "lora1", format: "lora-adapter", baseArtifactId: "base1", architecture: "qwen3" };
    storeArtifact(dir, base, { "model.gguf": "WEIGHT" });
    storeArtifact(dir, lora, { "adapter_model.safetensors": "LORA", "adapter_config.json": '{"r":8}' });
    const rows = tenantCatalogRows([
      { ...base, files: [{ path: "model.gguf", bytes: 6 }] },
      { ...lora, files: [{ path: "adapter_model.safetensors", bytes: 4 }, { path: "adapter_config.json", bytes: 7 }] },
    ]);
    const store = createFileModelStore(dir, vi.fn(), { rows: () => rows });
    const baseFile = path.resolve(dir, "tenant", "base1", "model.gguf");
    for (const model of ["tenant-base1", "tenant-lora1"]) {
      const opened = await store.open(rows.find((r) => r.model === model)!.ref);
      expect(opened.path).toBe(baseFile);
      await opened.stream.cancel();
      await opened.loraAdapter?.chunks.cancel();
    }
  });
});
