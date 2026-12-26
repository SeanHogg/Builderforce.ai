/** A catalog row that pins its file: which file is opened as that model, and when it is read to find out. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { createFileModelStore, withModelFileOverride, type FileModelStore } from "./modelFiles.js";
import { FILE_DIGESTS_DIR, createFileDigests } from "./pinnedFile.js";
import * as fileDigest from "./fileDigest.js";

const GOOD = "the published weights";
const SWAPPED = "other bytes, as long!";
const SHA = createHash("sha256").update(GOOD).digest("hex");
const REVISION = "a".repeat(40);
const REF = "local/bfi/pinned-model";

vi.mock("@seanhogg/builderforce-local-inference", async (original) => {
  const real = await original<typeof import("@seanhogg/builderforce-local-inference")>();
  const { createHash: hash } = await import("node:crypto");
  const row = {
    ...real.localCatalogModel("local/bfi/bonsai-1.7b-q1_0")!,
    ref: "local/bfi/pinned-model", label: "Pinned", bytes: 21,
    source: { kind: "hf-file", repo: "org/repo", file: "pinned.gguf", pin: { revision: "a".repeat(40), sha256: hash("sha256").update("the published weights").digest("hex") } },
  } as const;
  return { ...real, localCatalogModel: (ref: string) => (ref === row.ref ? row : real.localCatalogModel(ref)) };
});
vi.mock("./fileDigest.js", async (original) => {
  const real = await original<typeof import("./fileDigest.js")>();
  return { ...real, sha256OfFile: vi.fn(real.sha256OfFile) };
});

const dirs: string[] = [];
const tempDir = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "bf-pin-"));
  dirs.push(dir);
  return dir;
};
const hashed = vi.mocked(fileDigest.sha256OfFile);
afterEach(() => {
  hashed.mockClear();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const textOf = async (store: Pick<FileModelStore, "open">): Promise<string> => new Response((await store.open(REF)).stream).text();
const answering = (text: string) => vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(text, { headers: { "content-length": String(text.length) } }));

describe("a pinned model's file in the store", () => {
  it("regression: is fetched at the pinned revision and checked against the pin, without asking the hub", async () => {
    const dir = tempDir();
    const fetchImpl = answering(GOOD);
    const hubDigests = vi.fn(async () => ({ sha256: "f".repeat(64), bytes: GOOD.length }));
    const store = createFileModelStore(dir, fetchImpl, { hubDigests });
    await store.download(REF);
    expect(String(fetchImpl.mock.calls[0]![0])).toBe(`https://huggingface.co/org/repo/resolve/${REVISION}/pinned.gguf`);
    expect(hubDigests).not.toHaveBeenCalled();
    expect(await textOf(store)).toBe(GOOD);
    expect(hashed).toHaveBeenCalledTimes(1);
  });

  it("regression: a download that is not the pinned file is not kept", async () => {
    const dir = tempDir();
    const store = createFileModelStore(dir, answering(SWAPPED));
    await expect(store.download(REF)).rejects.toMatchObject({ code: "artifact_digest_mismatch" });
    expect(readdirSync(dir).filter((f) => f.startsWith("pinned"))).toEqual([]);
  });

  it("regression: a copy that was already there is read once, and not again at the next start", async () => {
    const dir = tempDir();
    writeFileSync(path.join(dir, "pinned.gguf"), GOOD);
    const store = createFileModelStore(dir, answering(GOOD));
    expect(await textOf(store)).toBe(GOOD);
    expect(await textOf(store)).toBe(GOOD);
    expect(await textOf(createFileModelStore(dir, answering(GOOD)))).toBe(GOOD);
    expect(hashed).toHaveBeenCalledTimes(1);
  });

  it("regression: another file under that name is refused with its reason, and left where it is", async () => {
    const dir = tempDir();
    const file = path.join(dir, "pinned.gguf");
    writeFileSync(file, SWAPPED);
    const store = createFileModelStore(dir, answering(GOOD));
    await expect(store.open(REF)).rejects.toThrow(new RegExp(`^model_file_refused: .*pinned\\.gguf is not the published Pinned file .*${SHA}`));
    expect(readFileSync(file, "utf8")).toBe(SWAPPED);
  });

  it("regression: a file replaced after it was accepted is refused, in this process and the next", async () => {
    const dir = tempDir();
    const file = path.join(dir, "pinned.gguf");
    writeFileSync(file, GOOD);
    const store = createFileModelStore(dir, answering(GOOD));
    expect(await textOf(store)).toBe(GOOD);
    writeFileSync(file, SWAPPED);
    utimesSync(file, new Date(1_000), new Date(2_000_000));
    await expect(store.open(REF)).rejects.toThrow(/^model_file_refused: /);
    await expect(createFileModelStore(dir, answering(GOOD)).open(REF)).rejects.toThrow(/^model_file_refused: /);
  });

  it("regression: a file swapped while it is being opened is refused", async () => {
    const dir = tempDir();
    const file = path.join(dir, "pinned.gguf");
    writeFileSync(file, GOOD);
    hashed.mockImplementationOnce(async (of) => {
      const { sha256OfFile } = await vi.importActual<typeof import("./fileDigest.js")>("./fileDigest.js");
      const sha256 = await sha256OfFile(of);
      writeFileSync(file, `${SWAPPED}, longer`);
      return sha256;
    });
    await expect(createFileModelStore(dir, answering(GOOD)).open(REF)).rejects.toThrow(/changed while it was being checked/);
  });
});

describe("a model file the host was pointed at", () => {
  const over = (file: string, storeDir: string) => withModelFileOverride(createFileModelStore(storeDir, answering(GOOD)), file, storeDir);

  it("regression: is used when it is the pinned file, whatever its name, and remembered between starts", async () => {
    const [storeDir, file] = [tempDir(), path.join(tempDir(), "mine.gguf")];
    writeFileSync(file, GOOD);
    expect(await textOf(over(file, storeDir))).toBe(GOOD);
    expect(await textOf(over(file, storeDir))).toBe(GOOD);
    expect(hashed).toHaveBeenCalledTimes(1);
    expect(readdirSync(path.dirname(file))).toEqual(["mine.gguf"]);
  });

  it("regression: is refused when it is another file", async () => {
    const [storeDir, file] = [tempDir(), path.join(tempDir(), "mine.gguf")];
    writeFileSync(file, SWAPPED);
    await expect(over(file, storeDir).open(REF)).rejects.toThrow(/^model_file_refused: .*mine\.gguf/);
  });

  it("stays unchecked for a model without a pin", async () => {
    const [storeDir, file] = [tempDir(), path.join(tempDir(), "mine.gguf")];
    writeFileSync(file, SWAPPED);
    expect(await new Response((await over(file, storeDir).open("local/bfi/bonsai-1.7b-q1_0")).stream).text()).toBe(SWAPPED);
    expect(hashed).not.toHaveBeenCalled();
  });
});

describe("the record of a check", () => {
  it("regression: one that cannot be read is reported and the file is read again", async () => {
    const [storeDir, file] = [tempDir(), path.join(tempDir(), "m.gguf")];
    writeFileSync(file, GOOD);
    const pin = { sha256: SHA, bytes: GOOD.length };
    expect(await createFileDigests(storeDir).matches(file, pin)).toBe(true);
    const [record] = readdirSync(path.join(storeDir, FILE_DIGESTS_DIR));
    writeFileSync(path.join(storeDir, FILE_DIGESTS_DIR, record!), "{");
    const report = vi.fn();
    expect(await createFileDigests(storeDir, report).matches(file, pin)).toBe(true);
    expect(report).toHaveBeenCalledTimes(1);
    expect(hashed).toHaveBeenCalledTimes(2);
  });

  it("a file of another size, or none, is not read at all", async () => {
    const file = path.join(tempDir(), "m.gguf");
    expect(await createFileDigests().matches(file, { sha256: SHA, bytes: 5 })).toBe(false);
    writeFileSync(file, GOOD);
    expect(await createFileDigests().matches(file, { sha256: SHA, bytes: 5 })).toBe(false);
    expect(hashed).not.toHaveBeenCalled();
  });
});

it("regression: a same-size replacement with the old modification time needs a fresh digest", async () => {
  const dir = tempDir();
  const file = path.join(dir, "pinned.gguf");
  const stamp = new Date("2025-01-01T00:00:00Z");
  const pin = { sha256: SHA, bytes: GOOD.length };
  writeFileSync(file, GOOD);
  utimesSync(file, stamp, stamp);
  const cache = createFileDigests(dir);
  expect(await cache.matches(file, pin)).toBe(true);
  const other = path.join(dir, "replacement.gguf");
  writeFileSync(other, SWAPPED);
  utimesSync(other, stamp, stamp);
  renameSync(other, file);
  expect(await cache.matches(file, pin)).toBe(false);
  expect(await createFileDigests(dir).matches(file, pin)).toBe(false);
});

it("regression: download reuses a verified pinned file offline and repairs a different file", async () => {
  const dir = tempDir();
  const file = path.join(dir, "pinned.gguf");
  writeFileSync(file, GOOD);
  const fetchImpl = answering(GOOD);
  const store = createFileModelStore(dir, fetchImpl);
  const progress = vi.fn();
  await store.download(REF, progress);
  expect(fetchImpl).not.toHaveBeenCalled();
  expect(progress).toHaveBeenLastCalledWith(1);
  writeFileSync(file, SWAPPED);
  await store.download(REF);
  expect(fetchImpl).toHaveBeenCalledOnce();
  expect(await textOf(store)).toBe(GOOD);
});
