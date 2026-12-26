import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readStoredIndexOutcome } from "./knowledge/index/persistence.js";
import { nodeIndexFiles } from "./node-index-layout.js";

describe("nodeIndexFiles.read (the real disk adapter)", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "node-index-files-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("returns undefined for a missing file", async () => {
    await expect(nodeIndexFiles.read(path.join(dir, "absent.idx"))).resolves.toBeUndefined();
  });

  it("returns the bytes of an existing file", async () => {
    const file = path.join(dir, "present.idx");
    await writeFile(file, new Uint8Array([1, 2, 3]));
    expect(Array.from((await nodeIndexFiles.read(file))!)).toEqual([1, 2, 3]);
  });

  it("regression: rejects a failure other than ENOENT (a directory where the file should be) instead of reporting it absent", async () => {
    const file = path.join(dir, "blocked.idx");
    await mkdir(file);
    await expect(nodeIndexFiles.read(file)).rejects.toMatchObject({ code: expect.not.stringMatching(/^ENOENT$/) });
  });

  it("makes readStoredIndexOutcome see the failed read as unreadable, and a missing file as none", async () => {
    const blocked = path.join(dir, "blocked.idx");
    await mkdir(blocked);
    expect((await readStoredIndexOutcome(nodeIndexFiles, blocked, undefined)).kind).toBe("unreadable");
    expect((await readStoredIndexOutcome(nodeIndexFiles, path.join(dir, "absent.idx"), undefined)).kind).toBe("none");
  });
});

describe("nodeIndexFiles.list and createExclusive", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "node-index-files-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("lists a folder's names, and none for a folder that does not exist", async () => {
    await writeFile(path.join(dir, "a.idx"), "x");
    expect(await nodeIndexFiles.list!(dir)).toEqual(["a.idx"]);
    expect(await nodeIndexFiles.list!(path.join(dir, "absent"))).toEqual([]);
  });

  it("lets exactly one of several creators win, in a folder it makes", async () => {
    const file = path.join(dir, "new", "x.lock");
    const won = await Promise.all(Array.from({ length: 8 }, (_, i) => nodeIndexFiles.createExclusive!(file, String(i))));
    expect(won.filter(Boolean)).toHaveLength(1);
    expect(new TextDecoder().decode(await nodeIndexFiles.read(file))).toBe(String(won.indexOf(true)));
  });
});
