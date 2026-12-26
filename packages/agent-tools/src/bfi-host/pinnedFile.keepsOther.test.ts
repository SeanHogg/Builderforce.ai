/** A row that was pinned after people had downloaded it (Bonsai 4B): a new download is held to the pin, a file already there is not. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { localCatalogModel } from "@seanhogg/builderforce-local-inference";
import { createFileModelStore, withModelFileOverride, type FileModelStore } from "./modelFiles.js";
import { FILE_DIGESTS_DIR, openAsPinned } from "./pinnedFile.js";

const GOOD = "the published weights";
const OLDER = "the weights of before";
const REF = "local/bfi/bonsai-4b-q1_0";

vi.mock("@seanhogg/builderforce-local-inference", async (original) => {
  const real = await original<typeof import("@seanhogg/builderforce-local-inference")>();
  const { createHash } = await import("node:crypto");
  const bonsai = real.localCatalogModel("local/bfi/bonsai-4b-q1_0")!;
  if (bonsai.source.kind !== "hf-file") throw new Error("the Bonsai catalog row is an hf-file");
  const sha256 = createHash("sha256").update("the published weights").digest("hex");
  const row = { ...bonsai, bytes: 21, source: { ...bonsai.source, pin: { ...bonsai.source.pin!, sha256 } } };
  return { ...real, localCatalogModel: (ref: string) => (ref === row.ref ? row : real.localCatalogModel(ref)) };
});

const dirs: string[] = [];
const tempDir = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "bf-keep-"));
  dirs.push(dir);
  return dir;
};
const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
afterEach(() => {
  log.mockClear();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const textOf = async (store: Pick<FileModelStore, "open">): Promise<string> => new Response((await store.open(REF)).stream).text();
const answering = (text: string) => vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(text, { headers: { "content-length": String(text.length) } }));

describe("a model pinned after it was first downloaded", () => {
  it("regression: a new download is fetched at the pinned revision and refused when it is another file", async () => {
    const fetchImpl = answering(OLDER);
    await expect(createFileModelStore(tempDir(), fetchImpl).download(REF)).rejects.toMatchObject({ code: "artifact_digest_mismatch" });
    expect(String(fetchImpl.mock.calls[0]![0])).toContain("/resolve/78f2c2bacd0904ffaba24b4873ed975e5818354a/Bonsai-4B-Q1_0.gguf");
  });

  it("regression: another file already on disk still opens; it is told once, not deleted, and nothing is downloaded", async () => {
    const dir = tempDir();
    const file = path.join(dir, "Bonsai-4B-Q1_0.gguf");
    writeFileSync(file, OLDER);
    const fetchImpl = answering(GOOD);
    const store = createFileModelStore(dir, fetchImpl);
    expect(await textOf(store)).toBe(OLDER);
    await vi.waitFor(() => expect(log).toHaveBeenCalledTimes(1));
    expect(String(log.mock.calls[0]![0])).toMatch(/Bonsai-4B-Q1_0\.gguf is not the published Bonsai 4B .* still used/);
    expect(await textOf(store)).toBe(OLDER);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(log).toHaveBeenCalledTimes(1);
    expect(await store.status(REF)).toBe("ready");
    expect(readFileSync(file, "utf8")).toBe(OLDER);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("the published file is opened without a word", async () => {
    const dir = tempDir();
    writeFileSync(path.join(dir, "Bonsai-4B-Q1_0.gguf"), GOOD);
    expect(await textOf(createFileModelStore(dir, answering(GOOD)))).toBe(GOOD);
    await vi.waitFor(() => expect(readdirSync(path.join(dir, FILE_DIGESTS_DIR)).filter((f) => f.endsWith(".json"))).toHaveLength(1), 5_000);
    expect(log).not.toHaveBeenCalled();
  });

  it("regression: a file the host was pointed at is opened and not checked", async () => {
    const mine = path.join(tempDir(), "mine.gguf");
    writeFileSync(mine, OLDER);
    const digests = { matches: vi.fn(), tellOther: vi.fn() };
    const open = async () => ({ stream: new ReadableStream<Uint8Array>(), bytes: 21 });
    await openAsPinned(localCatalogModel(REF), mine, digests, open, true);
    expect(digests.tellOther).not.toHaveBeenCalled();
    await openAsPinned(localCatalogModel(REF), mine, digests, open);
    expect(digests.tellOther).toHaveBeenCalledTimes(1);
    expect(digests.matches).not.toHaveBeenCalled();
    expect(await textOf(withModelFileOverride(createFileModelStore(tempDir(), answering(GOOD)), mine))).toBe(OLDER);
  });
});

describe("the Bonsai 4B row", () => {
  it("names one published file, by revision", async () => {
    const real = await vi.importActual<typeof import("@seanhogg/builderforce-local-inference")>("@seanhogg/builderforce-local-inference");
    expect(real.localCatalogModel(REF)).toMatchObject({
      bytes: 572_270_624,
      source: { pin: { revision: "78f2c2bacd0904ffaba24b4873ed975e5818354a", sha256: "4524b3f997f0f06444e568d1f26e2efd69effa3218c7ad3047432fb171e42168", keepsOther: true } },
    });
    expect(localCatalogModel(REF)?.bytes).toBe(21);
  });
});

it("regression: a missing strictly pinned file cannot be opened during a concurrent download", async () => {
  const row = localCatalogModel(REF)!;
  if (row.source.kind !== "hf-file") throw new Error("expected a pinned file");
  const source = { ...row.source, pin: { ...row.source.pin!, keepsOther: undefined } };
  const open = vi.fn(async () => ({ stream: new ReadableStream<Uint8Array>(), bytes: 21 }));
  const digests = { matches: vi.fn(), tellOther: vi.fn() };
  await expect(openAsPinned({ ...row, source }, path.join(tempDir(), "missing.gguf"), digests, open))
    .rejects.toThrow("model_not_downloaded");
  expect(open).not.toHaveBeenCalled();
});
