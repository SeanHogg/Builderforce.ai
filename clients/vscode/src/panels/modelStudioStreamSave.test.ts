import { mkdirSync, mkdtempSync, promises as fsPromises, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createStreamSaveSessions } from "./modelStudioStreamSave";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "bf-stream-save-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const bytes = (text: string) => new TextEncoder().encode(text);

describe("createStreamSaveSessions", () => {
  it("regression: chunks land in a part file and a clean close renames it over the target (M3)", async () => {
    const saves = createStreamSaveSessions();
    const target = path.join(dir, "model.gguf");
    const id = await saves.open(target);
    await Promise.all([saves.write(id, bytes("ab")), saves.write(id, bytes("cd"))]);
    expect(readdirSync(dir)).toEqual([expect.stringMatching(/^model\.gguf\.part-\d+-[0-9a-f]+$/)]);

    expect(await saves.close(id, false)).toBe(true);
    expect(readFileSync(target, "utf8")).toBe("abcd");
    expect(readdirSync(dir)).toEqual(["model.gguf"]);
  });

  it("regression: an aborted save (the digest did not match) leaves no file and keeps what was there", async () => {
    const saves = createStreamSaveSessions();
    const target = path.join(dir, "model.gguf");
    writeFileSync(target, "previous");
    const id = await saves.open(target);
    await saves.write(id, bytes("tampered"));

    expect(await saves.close(id, true)).toBe(false);
    expect(readFileSync(target, "utf8")).toBe("previous");
    expect(readdirSync(dir)).toEqual(["model.gguf"]);
  });

  it("regression: closing the panel aborts every open save", async () => {
    const saves = createStreamSaveSessions();
    const id = await saves.open(path.join(dir, "a.gguf"));
    await saves.write(id, bytes("partial"));
    await saves.abortAll();
    expect(readdirSync(dir)).toEqual([]);
    await expect(saves.close(id, false)).rejects.toThrow(/no open save/);
  });
});

describe("createStreamSaveSessions — after the panel closed", () => {
  it("regression: a save dialog that resolves after the panel closed opens no part file and no handle", async () => {
    const saves = createStreamSaveSessions({ report: () => undefined, closedMessage: "closed" });
    await saves.abortAll();
    await expect(saves.open(path.join(dir, "late.gguf"))).rejects.toThrow("closed");
    expect(readdirSync(dir)).toEqual([]);
  });

  it("regression: a failed discard during the close is reported, never dropped", async () => {
    const report = vi.fn();
    const saves = createStreamSaveSessions({ report });
    const id = await saves.open(path.join(dir, "m.gguf"));
    const rm = vi.spyOn(fsPromises, "rm").mockRejectedValueOnce(new Error("EBUSY: resource busy"));
    try {
      await saves.abortAll();
    } finally {
      rm.mockRestore();
    }
    expect(saves.isOpen(id)).toBe(false);
    expect(report).toHaveBeenCalledWith(expect.stringContaining(`${id} failed: EBUSY`));
  });
});

describe("createStreamSaveSessions — a target that is not a local file", () => {
  it("regression: streams into a temp part file, copies it over the target on a clean close, then removes it", async () => {
    const tmp = path.join(dir, "tmp");
    mkdirSync(tmp);
    const copied: string[] = [];
    const saves = createStreamSaveSessions({ tmpDir: tmp });
    const id = await saves.open({ kind: "copy", name: "model.gguf", commit: async (part) => { copied.push(readFileSync(part, "utf8")); } });
    expect(readdirSync(tmp)).toEqual([expect.stringMatching(/^model\.gguf\.part-\d+-[0-9a-f]+$/)]);
    await saves.write(id, bytes("remote"));

    expect(await saves.close(id, false)).toBe(true);
    expect(copied).toEqual(["remote"]);
    expect(readdirSync(tmp)).toEqual([]);
  });

  it("regression: an aborted copy removes the temp part file and never commits", async () => {
    const tmp = path.join(dir, "tmp");
    mkdirSync(tmp);
    const commit = vi.fn(async () => undefined);
    const saves = createStreamSaveSessions({ tmpDir: tmp });
    const id = await saves.open({ kind: "copy", name: "model.gguf", commit });
    await saves.write(id, bytes("tampered"));
    expect(await saves.close(id, true)).toBe(false);
    expect(commit).not.toHaveBeenCalled();
    expect(readdirSync(tmp)).toEqual([]);
  });

  it("regression: a commit that fails on close, then an abort: the abort resolves false and the commit error is what surfaces", async () => {
    const tmp = path.join(dir, "tmp");
    mkdirSync(tmp);
    const saves = createStreamSaveSessions({ tmpDir: tmp });
    const id = await saves.open({ kind: "copy", name: "model.gguf", commit: async () => { throw new Error("NoPermissions"); } });
    const closed = saves.close(id, false);
    const aborted = saves.close(id, true);
    await expect(closed).rejects.toThrow("NoPermissions");
    await expect(aborted).resolves.toBe(false);
    await expect(saves.close(id, true)).resolves.toBe(false);
    expect(readdirSync(tmp)).toEqual([]);
  });

  it("regression: opening a copy save sweeps the orphaned part files a dead writer left in the temp folder", async () => {
    const tmp = path.join(dir, "tmp");
    mkdirSync(tmp);
    // pid 2^31-1 is never a live process: a crashed host's leftover.
    writeFileSync(path.join(tmp, "model.gguf.part-2147483647-deadbeef"), "orphan");
    const saves = createStreamSaveSessions({ tmpDir: tmp });

    const remote = await saves.open({ kind: "copy", name: "model.gguf", commit: async () => undefined });
    expect(readdirSync(tmp)).toEqual([expect.stringMatching(new RegExp(`^model\\.gguf\\.part-${process.pid}-`))]);
    await saves.close(remote, true);
  });

  it("regression: a save into a person's folder never deletes another program's <name>.part download", async () => {
    // Firefox's in-progress download of the same name, in Downloads.
    writeFileSync(path.join(dir, "model.gguf.part"), "someone else's bytes");
    const saves = createStreamSaveSessions();
    const local = await saves.open(path.join(dir, "model.gguf"));
    expect(readFileSync(path.join(dir, "model.gguf.part"), "utf8")).toBe("someone else's bytes");
    await saves.close(local, true);
    expect(readdirSync(dir)).toEqual(["model.gguf.part"]);
  });

  it("regression: a save into a person's folder sweeps a pid-owned orphan our crashed save left there", async () => {
    // pid 2^31-1 is never a live process: a crashed host's leftover beside the target; and another program's plain .part.
    writeFileSync(path.join(dir, "model.gguf.part-2147483647-deadbeef"), "orphan");
    writeFileSync(path.join(dir, "model.gguf.part"), "someone else's bytes");
    const saves = createStreamSaveSessions();
    const local = await saves.open(path.join(dir, "model.gguf"));
    expect(readdirSync(dir).filter((name) => name.includes("2147483647"))).toEqual([]);
    expect(readFileSync(path.join(dir, "model.gguf.part"), "utf8")).toBe("someone else's bytes");
    await saves.close(local, true);
  });

  it("regression: a sweep that fails is reported and the save still opens", async () => {
    const tmp = path.join(dir, "tmp");
    mkdirSync(tmp);
    writeFileSync(path.join(tmp, "model.gguf.part-2147483647-deadbeef"), "orphan");
    const report = vi.fn();
    const saves = createStreamSaveSessions({ tmpDir: tmp, report });
    const rm = vi.spyOn(fsPromises, "rm").mockRejectedValueOnce(new Error("EBUSY: resource busy"));
    let id = "";
    try {
      id = await saves.open({ kind: "copy", name: "model.gguf", commit: async () => undefined });
    } finally {
      rm.mockRestore();
    }
    expect(saves.isOpen(id)).toBe(true);
    expect(report).toHaveBeenCalledWith(expect.stringContaining("EBUSY"));
    await saves.close(id, true);
  });

  it("a failed copy fails the save and still removes the temp part file", async () => {
    const tmp = path.join(dir, "tmp");
    mkdirSync(tmp);
    const saves = createStreamSaveSessions({ tmpDir: tmp });
    const id = await saves.open({ kind: "copy", name: "model.gguf", commit: async () => { throw new Error("NoPermissions"); } });
    await expect(saves.close(id, false)).rejects.toThrow("NoPermissions");
    expect(readdirSync(tmp)).toEqual([]);
  });
});

describe("the part file's place", () => {
  it("puts a local target's part file beside it, and any other target's under the temp folder by its base name", async () => {
    const saves = createStreamSaveSessions({ tmpDir: dir });
    const local = await saves.open(path.join(dir, "a.gguf"));
    expect(readdirSync(dir)).toEqual([expect.stringMatching(/^a\.gguf\.part-\d+-[0-9a-f]+$/)]);
    await saves.close(local, true);
    const remote = await saves.open({ kind: "copy", name: "../../evil/b.gguf", commit: async () => undefined });
    expect(readdirSync(dir)).toEqual([expect.stringMatching(/^b\.gguf\.part-\d+-[0-9a-f]+$/)]);
    await saves.close(remote, true);
  });
});
