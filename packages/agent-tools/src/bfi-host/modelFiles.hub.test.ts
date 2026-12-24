import { afterEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { HF_LINKED_ETAG_HEADER } from "@builderforce/model-artifact";
import { localCatalogModel } from "@seanhogg/builderforce-local-inference";
import { createHubLfsLookup, hubTreeUrl } from "@seanhogg/builderforce-local-inference/model-store";
import { createFileModelStore } from "./modelFiles.js";

/**
 * A catalog `hf-file` model through the ONE Node file store: verified against the hub's LFS
 * sha256 (`X-Linked-Etag`) before it is renamed into place, refused on a mismatch, and checked by
 * size alone when the hub publishes no sha256 (a non-LFS file).
 */
const BONSAI = "local/bfi/bonsai-1.7b-q1_0";
const dirs: string[] = [];
const tempDir = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "bf-hub-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const BYTES = new Uint8Array(1000).fill(9);
const SHA = createHash("sha256").update(BYTES).digest("hex");
const answer = (bytes: Uint8Array, etag?: string) => async () =>
  new Response(bytes.slice(), { headers: { "content-length": String(bytes.byteLength), ...(etag ? { [HF_LINKED_ETAG_HEADER]: etag } : {}) } });

describe("createFileModelStore — Hugging Face file digest", () => {
  it("regression: an LFS file whose etag matches lands and reads ready", async () => {
    const store = createFileModelStore(tempDir(), answer(BYTES, `W/"${SHA}"`));
    await store.download(BONSAI);
    expect(await store.status(BONSAI)).toBe("ready");
  });

  it("regression: an LFS file whose bytes do not match its etag is refused and leaves nothing behind", async () => {
    const dir = tempDir();
    const store = createFileModelStore(dir, answer(new Uint8Array(1000).fill(7), `"${SHA}"`));
    await expect(store.download(BONSAI)).rejects.toMatchObject({ code: "artifact_digest_mismatch" });
    expect(await store.status(BONSAI)).toBe("absent");
    expect(readdirSync(dir).filter((f) => f.includes(".part-"))).toEqual([]);
  });

  it("regression: a non-LFS file (git-sha1 etag, or none) is not refused: its size is the check", async () => {
    const sha1 = createFileModelStore(tempDir(), answer(BYTES, `"${"c".repeat(40)}"`));
    await sha1.download(BONSAI);
    expect(await sha1.status(BONSAI)).toBe("ready");
    const none = createFileModelStore(tempDir(), answer(BYTES));
    await none.download(BONSAI);
    expect(await none.status(BONSAI)).toBe("ready");
  });
});

/** The hub API tree of the Bonsai row's repo, listing its GGUF with `sha256`. */
const bonsaiSource = (() => {
  const source = localCatalogModel(BONSAI)?.source;
  if (source?.kind !== "hf-file") throw new Error("the Bonsai catalog row is an hf-file");
  return source;
})();
const tree = (sha256: string) =>
  vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => Response.json([{ path: bonsaiSource.file, type: "file", size: 1, lfs: { oid: sha256, size: BYTES.byteLength } }]));

describe("createFileModelStore — the hub API LFS digest comes first", () => {
  it("regression: the API digest wins over a contradicting etag header", async () => {
    const api = tree(SHA);
    const store = createFileModelStore(tempDir(), answer(BYTES, `"${"d".repeat(64)}"`), { hubDigests: createHubLfsLookup(api, () => {}) });
    await store.download(BONSAI);
    expect(await store.status(BONSAI)).toBe("ready");
    expect(String(api.mock.calls[0]![0])).toBe(hubTreeUrl(bonsaiSource.repo));
  });

  it("regression: bytes that do not match the API digest are refused and leave nothing behind", async () => {
    const dir = tempDir();
    const store = createFileModelStore(dir, answer(BYTES), { hubDigests: createHubLfsLookup(tree("e".repeat(64)), () => {}) });
    await expect(store.download(BONSAI)).rejects.toMatchObject({ code: "artifact_digest_mismatch" });
    expect(await store.status(BONSAI)).toBe("absent");
    expect(readdirSync(dir).filter((f) => f.includes(".part-"))).toEqual([]);
  });

  it("regression: a failed API call is reported, then the etag header verifies the file", async () => {
    const report = vi.fn();
    const failing = createHubLfsLookup(async () => new Response("nope", { status: 404 }), report);
    const store = createFileModelStore(tempDir(), answer(BYTES, `"${SHA}"`), { hubDigests: failing });
    await store.download(BONSAI);
    expect(report).toHaveBeenCalledTimes(1);
    expect(await store.status(BONSAI)).toBe("ready");
  });

  it("regression: a failed API call and no etag fall back to the size check", async () => {
    const report = vi.fn();
    const failing = createHubLfsLookup(async () => {
      throw new TypeError("offline");
    }, report);
    const store = createFileModelStore(tempDir(), answer(BYTES), { hubDigests: failing });
    await store.download(BONSAI);
    expect(report).toHaveBeenCalledTimes(1);
    expect(await store.status(BONSAI)).toBe("ready");
  });

  it("regression: one API call serves a whole batch of downloads from the repo", async () => {
    const api = tree(SHA);
    const hubDigests = createHubLfsLookup(api, () => {});
    for (const dir of [tempDir(), tempDir()]) await createFileModelStore(dir, answer(BYTES), { hubDigests }).download(BONSAI);
    expect(api).toHaveBeenCalledTimes(1);
  });
});
