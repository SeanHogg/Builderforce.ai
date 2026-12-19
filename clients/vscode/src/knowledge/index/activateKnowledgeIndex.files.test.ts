/**
 * G128: the editor's index files (`workspaceIndexFiles`) over a real disk. `read` answers "no file" only for `FileNotFound`;
 * any other `workspace.fs` failure propagates — so the host serves a stand-in for an unreadable index and never saves it over
 * the last good file, where swallowing the failure made it a "missing" file and the fresh index replaced the good one.
 */

import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** The editor, as far as `workspace.fs` goes: the real disk, rejecting with `FileSystemError`s as VS Code does. */
const editor = vi.hoisted(() => ({ failReadsWith: undefined as string | undefined }));
vi.mock("vscode", async () => {
  const fs = await import("node:fs/promises");
  class FileSystemError extends Error {
    constructor(message: string, readonly code = "Unknown") { super(message); }
  }
  const codeOf = (error: unknown): string => {
    const errno = (error as NodeJS.ErrnoException).code;
    return errno === "ENOENT" ? "FileNotFound" : errno === "EEXIST" ? "FileExists" : errno === "EACCES" || errno === "EPERM" ? "NoPermissions" : "Unknown";
  };
  const fsCall = async <T>(uri: { fsPath: string }, call: () => Promise<T>): Promise<T> => {
    try {
      return await call();
    } catch (error) {
      throw new FileSystemError(uri.fsPath, codeOf(error));
    }
  };
  return {
    Uri: { file: (fsPath: string) => ({ fsPath }) },
    FileSystemError,
    workspace: {
      fs: {
        readFile: async (uri: { fsPath: string }) => {
          if (editor.failReadsWith) throw new FileSystemError(uri.fsPath, editor.failReadsWith);
          return fsCall(uri, async () => new Uint8Array(await fs.readFile(uri.fsPath)));
        },
        writeFile: (uri: { fsPath: string }, bytes: Uint8Array) => fsCall(uri, () => fs.writeFile(uri.fsPath, bytes)),
        rename: (from: { fsPath: string }, to: { fsPath: string }) => fsCall(from, () => fs.rename(from.fsPath, to.fsPath)),
        createDirectory: (uri: { fsPath: string }) => fsCall(uri, async () => { await fs.mkdir(uri.fsPath, { recursive: true }); }),
        delete: (uri: { fsPath: string }) => fsCall(uri, () => fs.rm(uri.fsPath)),
      },
    },
  };
});
// The adapter's module also wires activation; only its files are under test.
vi.mock("./hostKnowledgeIndex", () => ({ configureHostKnowledgeIndex: vi.fn(), markKnowledgeFileChanged: vi.fn() }));
vi.mock("../visualizerSession", () => ({ knowledgeRunsAt: () => false }));
vi.mock("../../diagnostics/errorReporter", () => ({ logLine: vi.fn() }));

import * as vscode from "vscode";
import { createHostKnowledgeIndex, knowledgeIndexPath, type IdleScheduler } from "@builderforce/agent-tools/knowledge-index";
import { srcRef, type KnowledgeGraph } from "@seanhogg/builderforce-memory/knowledge";
import { workspaceIndexFiles } from "./activateKnowledgeIndex";

const ROOT = "repo";
const idleNever: IdleScheduler = () => {};
const graphOf = (n: number, from = 0): KnowledgeGraph => ({
  scope: { rootId: ROOT, packs: ["code"], digest: "d" },
  nodes: Array.from({ length: n }, (_, i) => ({ ref: srcRef(ROOT, `src/file${i + from}.ts`), kind: "file", label: `file${i + from}.ts`, pack: "code", importance: 0.5, origin: "extracted" })),
  edges: [], findings: [], stats: { sources: n, nodes: n, stale: 0, truncated: false },
}) as never;

describe("the editor's knowledge index files: only FileNotFound is no file (G128)", () => {
  let dir: string;
  beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), "bf-kx-files-")); });
  afterEach(async () => {
    editor.failReadsWith = undefined;
    await rm(dir, { recursive: true, force: true });
  });

  it("reads bytes, and answers undefined for a missing file", async () => {
    const files = workspaceIndexFiles();
    const file = path.join(dir, "a.idx");
    await files.write(file, new Uint8Array([1, 2, 3]));
    expect([...(await files.read(file))!]).toEqual([1, 2, 3]);
    expect(await files.read(path.join(dir, "missing.idx"))).toBeUndefined();
  });

  it("regression: every other read failure propagates — a lock, a permission error, a directory in the file's place", async () => {
    const files = workspaceIndexFiles();
    const file = path.join(dir, "a.idx");
    await files.write(file, new Uint8Array([1]));
    for (const code of ["Unavailable", "NoPermissions", "Unknown"]) {
      editor.failReadsWith = code;
      await expect(files.read(file)).rejects.toMatchObject({ code });
    }
    editor.failReadsWith = undefined;
    const folder = path.join(dir, "folder.idx");
    await mkdir(folder);
    await expect(files.read(folder)).rejects.toBeInstanceOf(vscode.FileSystemError);
  });

  it("regression: a host whose index file cannot be read serves a stand-in and never saves it over the last good file", async () => {
    const files = workspaceIndexFiles();
    const file = knowledgeIndexPath(dir, ROOT);
    const first = createHostKnowledgeIndex({ rootId: ROOT, path: file, files, idle: idleNever });
    await first.upsertGraph(graphOf(12));
    await first.flush();
    const good = await readFile(file);

    editor.failReadsWith = "Unavailable";
    const errors: unknown[] = [];
    const index = createHostKnowledgeIndex({ rootId: ROOT, path: file, files, idle: idleNever, onError: (e) => errors.push(e) });
    expect(await index.size()).toBe(0);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ code: "Unavailable" });
    await index.upsertGraph(graphOf(2, 100));
    await index.flush();
    expect(Buffer.compare(await readFile(file), good)).toBe(0);

    // The file reads again: the stand-in is retired and the last good revision loads.
    editor.failReadsWith = undefined;
    await index.flush();
    expect(await index.size()).toBe(12);
    expect(Buffer.compare(await readFile(file), good)).toBe(0);
  });
});
