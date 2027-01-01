import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** A file is never lost to its own replacement: atomic on disk, and on any other file system the last copy is kept. */

/** The files of a file system that is not the disk, and how its rename behaves (VS Code's own deletes the target first). */
const remote = vi.hoisted(() => ({ files: new Map<string, string>(), rename: "works" as "works" | "refused" | "deletes the target, then fails" }));

vi.mock("vscode", async () => {
  const nodeFs = await import("node:fs/promises");
  const nodePath = await import("node:path");
  class FileSystemError extends Error {
    constructor(message: string, readonly code: string) { super(message); }
  }
  interface FakeUri { scheme: string; path: string; fsPath: string }
  const textOf = (path: string): string => {
    const text = remote.files.get(path);
    if (text === undefined) throw new FileSystemError(`${path} not found`, "FileNotFound");
    return text;
  };
  return {
    l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d+)\}/g, (_match, index: string) => String(args[Number(index)])) },
    FileSystemError,
    Uri: {
      joinPath: (base: FakeUri, ...parts: string[]): FakeUri => ({ scheme: base.scheme, path: [base.path, ...parts].join("/"), fsPath: nodePath.join(base.fsPath, ...parts) }),
    },
    workspace: {
      fs: {
        createDirectory: async ({ scheme, fsPath }: FakeUri) => { if (scheme === "file") await nodeFs.mkdir(fsPath, { recursive: true }); },
        stat: async ({ path }: FakeUri) => ({ size: textOf(path).length }),
        writeFile: async ({ scheme, path }: FakeUri, bytes: Uint8Array) => {
          if (scheme === "file") throw new Error("a file on disk is written by the atomic writer");
          remote.files.set(path, new TextDecoder().decode(bytes));
        },
        rename: async (from: FakeUri, to: FakeUri) => {
          if (remote.rename === "refused") throw new Error("read-only");
          if (remote.rename !== "works") { remote.files.delete(to.path); throw new Error("connection lost"); }
          remote.files.set(to.path, textOf(from.path));
          remote.files.delete(from.path);
        },
        delete: async ({ path }: FakeUri) => { textOf(path); remote.files.delete(path); },
      },
    },
  };
});

import type { Uri } from "vscode";
import { replaceFile } from "./replaceFile";

const REMOTE = { scheme: "vscode-vfs", path: "/ws", fsPath: "/ws" } as Uri;
let folder: string;
const onDisk = (): Uri => ({ scheme: "file", path: folder, fsPath: folder }) as Uri;

beforeEach(async () => {
  remote.files.clear();
  remote.rename = "works";
  folder = await mkdtemp(join(tmpdir(), "bf-replace-"));
});
afterEach(() => rm(folder, { recursive: true, force: true }));

it("regression: a file on disk is replaced by the atomic writer, never by VS Code's delete-then-rename", async () => {
  await replaceFile(onDisk(), "room.json", "old");
  await replaceFile(onDisk(), "room.json", "new");
  expect(await readFile(join(folder, "room.json"), "utf8")).toBe("new");
  expect(await readdir(folder)).toEqual(["room.json"]);
});

it("regression: when the old file is deleted and the new one cannot take its place, the only copy is kept and the error names it", async () => {
  remote.files.set("/ws/room.json", "old");
  remote.rename = "deletes the target, then fails";
  const error = await replaceFile(REMOTE, "room.json", "new").catch((reason: unknown) => reason as Error);
  const [[left, text]] = [...remote.files] as [[string, string]];
  expect(remote.files.size).toBe(1);
  expect(text).toBe("new");
  expect((error as Error).message).toContain(left.slice("/ws/".length));
  expect((error as Error).message).toContain("connection lost");
});

it("a rename refused before anything was deleted leaves the old file, and no temporary one", async () => {
  remote.files.set("/ws/room.json", "old");
  remote.rename = "refused";
  await expect(replaceFile(REMOTE, "room.json", "new")).rejects.toThrow("read-only");
  expect([...remote.files]).toEqual([["/ws/room.json", "old"]]);
});

it("a first write that fails leaves nothing behind", async () => {
  remote.rename = "refused";
  await expect(replaceFile(REMOTE, "room.json", "new")).rejects.toThrow("read-only");
  expect(remote.files.size).toBe(0);
});

it("regression: a refusal right before the replacement leaves the old file on either file system, and reaches the caller as it is", async () => {
  const refusal = new Error("changed meanwhile");
  const refuse = async () => { throw refusal; };
  await replaceFile(onDisk(), "room.json", "old");
  await expect(replaceFile(onDisk(), "room.json", "new", refuse)).rejects.toBe(refusal);
  expect(await readFile(join(folder, "room.json"), "utf8")).toBe("old");
  expect(await readdir(folder)).toEqual(["room.json"]);

  remote.files.set("/ws/room.json", "old");
  await expect(replaceFile(REMOTE, "room.json", "new", refuse)).rejects.toBe(refusal);
  expect([...remote.files]).toEqual([["/ws/room.json", "old"]]);
});
