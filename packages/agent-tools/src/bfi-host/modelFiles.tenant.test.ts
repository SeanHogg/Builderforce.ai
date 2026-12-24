import { afterEach, describe, expect, it, vi } from "vitest";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { tenantCatalogRows } from "@seanhogg/builderforce-local-inference";
import { createFileModelStore } from "./modelFiles.js";
import { manifestFor, manifestsOf } from "./tenantManifest.testUtil.js";

/**
 * The `tenant` source through the ONE file store: the tenant's own model downloads through
 * the host's authenticated client into `tenant/<artifactId>/` of the machine store, and is
 * ready only when every one of its files is.
 */

const dirs: string[] = [];
const tempDir = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "bf-tenant-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const LISTING = { id: "art1", format: "gguf", files: [{ path: "weights/model.gguf", bytes: 6 }, { path: "tokenizer.json", bytes: 4 }] };
const ROWS = tenantCatalogRows([LISTING]);
const REF = ROWS[0]!.ref;
/** The artifact's manifest: each file is verified against it. */
const manifestOf = manifestsOf(manifestFor(LISTING, { "weights/model.gguf": "WEIGHT", "tokenizer.json": "TOKS" }));

function body(text: string): Response {
  return new Response(text, { headers: { "content-length": String(Buffer.byteLength(text)) } });
}

describe("createFileModelStore — tenant source", () => {
  it("downloads every artifact file through the authenticated client into tenant/<id>/, then opens the model file", async () => {
    const dir = tempDir();
    const hfFetch = vi.fn();
    const tenantFetch = vi.fn(async (apiPath: string) => body(apiPath.endsWith("model.gguf") ? "WEIGHT" : "TOKS"));
    const store = createFileModelStore(dir, hfFetch, { rows: () => ROWS, tenantFetch, manifestOf });
    expect(await store.status(REF)).toBe("absent");
    const progress: number[] = [];
    await store.download(REF, (f) => progress.push(f));
    expect(hfFetch).not.toHaveBeenCalled();
    expect(tenantFetch.mock.calls.map((c) => c[0])).toEqual([
      "/api/models/artifacts/art1/files/weights/model.gguf",
      "/api/models/artifacts/art1/files/tokenizer.json",
    ]);
    expect(readFileSync(path.join(dir, "tenant", "art1", "weights", "model.gguf"), "utf8")).toBe("WEIGHT");
    expect(readFileSync(path.join(dir, "tenant", "art1", "tokenizer.json"), "utf8")).toBe("TOKS");
    expect(progress.at(-1)).toBe(1);
    expect(await store.status(REF)).toBe("ready");
    const opened = await store.open(REF);
    expect(opened.bytes).toBe(6);
    await opened.stream.cancel();
  });

  it("is not ready while any file is missing, and remove deletes the artifact folder", async () => {
    const dir = tempDir();
    const tenantFetch = vi.fn(async (apiPath: string) => (apiPath.endsWith("model.gguf") ? body("WEIGHT") : new Response("nope", { status: 503 })));
    const store = createFileModelStore(dir, vi.fn(), { rows: () => ROWS, tenantFetch, manifestOf });
    await expect(store.download(REF)).rejects.toThrow(/download_failed: HTTP 503/);
    expect(await store.status(REF)).toBe("absent");
    await store.remove(REF);
    expect(existsSync(path.join(dir, "tenant", "art1"))).toBe(false);
  });

  it("fails a tenant download plainly when the host has no authenticated client", async () => {
    const store = createFileModelStore(tempDir(), vi.fn(), { rows: () => ROWS, manifestOf });
    await expect(store.download(REF)).rejects.toThrow(/^tenant_fetch_unavailable/);
  });

  it("regression: a ref neither the catalog nor the tenant rows know is still unknown_model", async () => {
    const store = createFileModelStore(tempDir(), vi.fn(), { rows: () => ROWS });
    await expect(store.status("local/bfi/tenant-nope")).rejects.toThrow(/^unknown_model/);
  });
});
