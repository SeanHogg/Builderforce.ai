import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, rmdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSaveFolders, type SaveFolderPort } from "./modelStudioSaveFolder";
import { createStreamSaveSessions } from "./modelStudioStreamSave";

let root: string;

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "bf-save-folder-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

/** The folder port over this machine's disk (what a `file:` folder binds to). */
function diskPort(dir: string): SaveFolderPort {
  const at = (rel: string) => path.join(dir, ...rel.split("/"));
  return {
    exists: async (rel) => existsSync(at(rel)),
    mkdir: async (rel) => { mkdirSync(at(rel)); },
    remove: async (rel) => { if (existsSync(at(rel)) && statSync(at(rel)).isDirectory()) rmdirSync(at(rel));
      else rmSync(at(rel), { force: true }); },
    target: (rel) => ({ kind: "local", path: at(rel) }),
  };
}

const bytes = (text: string) => new TextEncoder().encode(text);

function setup() {
  const report = vi.fn();
  const sessions = createStreamSaveSessions({ report });
  const folders = createSaveFolders(sessions, {
    report,
    unsafePath: (p) => `unsafe ${p}`,
    unknownFolder: () => "unknown folder",
  });
  return { report, sessions, folders };
}

async function saveFile(env: ReturnType<typeof setup>, folderId: string, rel: string, text: string): Promise<void> {
  const id = await env.folders.openFile(folderId, rel);
  await env.sessions.write(id, bytes(text));
  await env.sessions.close(id, false);
}

describe("createSaveFolders", () => {
  it("regression: each manifest file lands at its path inside the folder, subfolders created", async () => {
    const env = setup();
    const folderId = env.folders.add(diskPort(root));
    await saveFile(env, folderId, "model-00001-of-00002.gguf", "one");
    await saveFile(env, folderId, "shards/deep/model-00002-of-00002.gguf", "two");

    expect(readFileSync(path.join(root, "model-00001-of-00002.gguf"), "utf8")).toBe("one");
    expect(readFileSync(path.join(root, "shards", "deep", "model-00002-of-00002.gguf"), "utf8")).toBe("two");
    expect(statSync(path.join(root, "shards")).isDirectory()).toBe(true);
  });

  it.each(["../escape.gguf", "/abs.gguf", "a\\b.gguf", "C:/x.gguf", "", 42])("regression: refuses the unsafe path %s and creates nothing", async (unsafe) => {
    const env = setup();
    const folderId = env.folders.add(diskPort(root));
    await expect(env.folders.openFile(folderId, unsafe)).rejects.toThrow(/^unsafe/);
    expect(readdirSync(root)).toEqual([]);
    expect(existsSync(path.join(root, "..", "escape.gguf"))).toBe(false);
  });

  it("regression: discard removes everything this export created and nothing that was there before", async () => {
    writeFileSync(path.join(root, "notes.txt"), "mine");
    mkdirSync(path.join(root, "shards"));
    writeFileSync(path.join(root, "shards", "keep.bin"), "mine too");
    const env = setup();
    const folderId = env.folders.add(diskPort(root));
    await saveFile(env, folderId, "model.gguf", "new");
    await saveFile(env, folderId, "shards/new.gguf", "new");
    await saveFile(env, folderId, "fresh/sub/new.gguf", "new");
    // One still streaming when the export failed.
    const open = await env.folders.openFile(folderId, "fresh/partial.gguf");
    await env.sessions.write(open, bytes("half"));

    await env.folders.discard(folderId);

    expect(readdirSync(root).sort()).toEqual(["notes.txt", "shards"]);
    expect(readdirSync(path.join(root, "shards"))).toEqual(["keep.bin"]);
    expect(env.sessions.isOpen(open)).toBe(false);
    expect(env.report).not.toHaveBeenCalled();
  });

  it("regression: discard never deletes unrelated contents of a new folder", async () => {
    const env = setup();
    const id = env.folders.add(diskPort(root));
    await saveFile(env, id, "fresh/model.gguf", "weights");
    writeFileSync(path.join(root, "fresh", "outside.txt"), "keep");
    await expect(env.folders.discard(id)).rejects.toThrow();
    expect(readdirSync(path.join(root, "fresh"))).toEqual(["outside.txt"]);
    expect(env.report).toHaveBeenCalled();
  });

  it("a file that existed before is never removed by a discard", async () => {
    writeFileSync(path.join(root, "model.gguf"), "previous");
    const env = setup();
    const folderId = env.folders.add(diskPort(root));
    const id = await env.folders.openFile(folderId, "model.gguf");
    await env.sessions.write(id, bytes("tampered"));
    await env.sessions.close(id, true);
    await env.folders.discard(folderId);
    expect(readFileSync(path.join(root, "model.gguf"), "utf8")).toBe("previous");
  });

  it("a discard whose removal fails reports it and rejects", async () => {
    const env = setup();
    const port = diskPort(root);
    const folderId = env.folders.add({ ...port, remove: async () => { throw new Error("EPERM"); } });
    await saveFile(env, folderId, "model.gguf", "new");
    await expect(env.folders.discard(folderId)).rejects.toThrow(/EPERM/);
    expect(env.report).toHaveBeenCalledWith(expect.stringContaining("model.gguf: EPERM"));
  });

  it("an unknown folder is refused; discarding one is a no-op", async () => {
    const env = setup();
    await expect(env.folders.openFile("nope", "a.gguf")).rejects.toThrow("unknown folder");
    await expect(env.folders.discard("nope")).resolves.toBeUndefined();
  });

  it("regression: a nested path after the panel closed creates no subfolder", async () => {
    const env = setup();
    const folderId = env.folders.add(diskPort(root));
    await env.sessions.abortAll();
    await expect(env.folders.openFile(folderId, "shards/x.gguf")).rejects.toThrow("unknown folder");
    expect(existsSync(path.join(root, "shards"))).toBe(false);
  });

  it("regression: a discard while a file is opening leaves no session and no folder", async () => {
    const env = setup();
    const port = diskPort(root);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const opened = vi.spyOn(env.sessions, "open");
    // The subfolder is made, then the discard lands while the next step is still pending.
    const folderId = env.folders.add({ ...port, exists: async (rel) => { if (rel === "shards/x.gguf") await gate; return port.exists(rel); } });
    const pending = env.folders.openFile(folderId, "shards/x.gguf");
    await vi.waitFor(() => expect(existsSync(path.join(root, "shards"))).toBe(true));

    await env.folders.discard(folderId);
    release();
    await expect(pending).rejects.toThrow("unknown folder");
    expect(opened).not.toHaveBeenCalled();
    expect(readdirSync(root)).toEqual([]);
    expect(env.report).not.toHaveBeenCalled();
  });

  it("regression: a discard while the file's session opens aborts that session and leaves no part file", async () => {
    const env = setup();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const open = env.sessions.open.bind(env.sessions);
    let sessionId = "";
    // The session (and its part file) is open; the discard lands before openFile hears back.
    vi.spyOn(env.sessions, "open").mockImplementation(async (target) => { sessionId = await open(target); await gate; return sessionId; });
    const folderId = env.folders.add(diskPort(root));
    const pending = env.folders.openFile(folderId, "x.gguf");
    await vi.waitFor(() => expect(sessionId).not.toBe(""));

    await env.folders.discard(folderId);
    release();
    await expect(pending).rejects.toThrow("unknown folder");
    expect(env.sessions.isOpen(sessionId)).toBe(false);
    expect(readdirSync(root)).toEqual([]);
  });

  it("regression: discardAll discards every folder, reporting each failure without stopping", async () => {
    const env = setup();
    const failing = env.folders.add({ ...diskPort(root), remove: async () => { throw new Error("EPERM"); } });
    await saveFile(env, failing, "a.gguf", "a");
    const second = mkdtempSync(path.join(tmpdir(), "bf-save-folder-b-"));
    try {
      const other = env.folders.add(diskPort(second));
      const open = await env.folders.openFile(other, "deep/b.gguf");
      await env.sessions.write(open, bytes("half"));

      await expect(env.folders.discardAll()).resolves.toBeUndefined();
      expect(env.report).toHaveBeenCalledWith(expect.stringContaining("a.gguf: EPERM"));
      expect(readdirSync(second)).toEqual([]);
      expect(env.sessions.isOpen(open)).toBe(false);
      await expect(env.folders.openFile(failing, "c.gguf")).rejects.toThrow("unknown folder");
    } finally {
      rmSync(second, { recursive: true, force: true });
    }
  });

  it("regression: forget on an unknown id is a no-op", () => {
    const env = setup();
    expect(() => env.folders.forget("nope")).not.toThrow();
  });

  it("regression: a forgotten folder's files stay after discardAll", async () => {
    const env = setup();
    const folderId = env.folders.add(diskPort(root));
    await saveFile(env, folderId, "shards/model-00001.gguf", "one");
    await saveFile(env, folderId, "model-00002.gguf", "two");
    env.folders.forget(folderId);
    env.folders.forget(folderId);

    await env.folders.discardAll();
    expect(readFileSync(path.join(root, "shards", "model-00001.gguf"), "utf8")).toBe("one");
    expect(readFileSync(path.join(root, "model-00002.gguf"), "utf8")).toBe("two");
    await expect(env.folders.openFile(folderId, "c.gguf")).rejects.toThrow("unknown folder");
  });

  it("regression: after the panel closed, a folder file opens nothing", async () => {
    const env = setup();
    const folderId = env.folders.add(diskPort(root));
    await env.sessions.abortAll();
    await expect(env.folders.openFile(folderId, "model.gguf")).rejects.toThrow();
    expect(readdirSync(root)).toEqual([]);
  });
});
