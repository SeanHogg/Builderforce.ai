import { existsSync, mkdirSync, mkdtempSync, promises as fsPromises, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The Model Studio panel's SAVE frames (`modelStudio.saveFileOpen` / `saveFileChunk` /
 * `saveFileClose`, and the folder save's `saveFolderOpen` / `saveFolderFile` / `saveFolderDiscard`)
 * over a real temp folder: a local target, a target that is not a `file:` URI, and a panel
 * closed while its save dialog was still open.
 */
const base = vi.hoisted(() => {
  const state = { responses: [] as Array<{ id?: string; ok: boolean; result?: unknown; error?: string }> };
  class WebviewPanelBase {
    protected readonly panel = { reveal: () => undefined };
    protected readonly ctx: unknown;
    constructor(ctx: unknown) {
      this.ctx = ctx;
    }
    protected post(): void {}
    protected respond(id: string | undefined, ok: boolean, result?: unknown, error?: string): void { state.responses.push({ id, ok, result, error }); }
    protected get isDisposed(): boolean { return false; }
  }
  return { state, WebviewPanelBase };
});

const ui = vi.hoisted(() => ({
  showSaveDialog: vi.fn(),
  showOpenDialog: vi.fn(),
  copies: [] as Array<{ from: string; to: string; content: string }>,
}));

vi.mock("vscode", async () => {
  const nodePath = await import("node:path");
  const fs = await import("node:fs");
  class Uri {
    constructor(readonly scheme: string, readonly path: string, readonly fsPath: string) {}
    static file(p: string): Uri { return new Uri("file", p.split(nodePath.sep).join("/"), p); }
    static joinPath(root: Uri, ...segments: string[]): Uri {
      return new Uri(root.scheme, [root.path, ...segments].join("/"), root.scheme === "file" ? nodePath.join(root.fsPath, ...segments) : [root.path, ...segments].join("/"));
    }
  }
  class FileSystemError extends Error {
    constructor(readonly code: string) { super(code); }
  }
  const notFound = () => new FileSystemError("FileNotFound");
  return {
    Uri,
    FileSystemError,
    window: { showSaveDialog: ui.showSaveDialog, showOpenDialog: ui.showOpenDialog },
    workspace: {
      workspaceFolders: undefined,
      fs: {
        writeFile: vi.fn(),
        copy: async (from: Uri, to: Uri) => { ui.copies.push({ from: from.fsPath, to: to.path, content: fs.readFileSync(from.fsPath, "utf8") }); },
        stat: async (uri: Uri) => { if (!fs.existsSync(uri.fsPath)) throw notFound(); return {}; },
        createDirectory: async (uri: Uri) => { fs.mkdirSync(uri.fsPath, { recursive: true }); },
        delete: async (uri: Uri) => { if (!fs.existsSync(uri.fsPath)) throw notFound(); fs.rmSync(uri.fsPath, { recursive: true }); },
      },
    },
    env: { language: "en" },
    l10n: { t: (s: string, ...args: unknown[]) => s.replace(/\{(\d+)\}/g, (_m, i: string) => String(args[Number(i)])) },
  };
});
vi.mock("./webviewShared", () => ({ WebviewPanelBase: base.WebviewPanelBase }));
vi.mock("../bfApi", () => ({ getTenantJwt: async () => "jwt", activeWorkspaceRole: async () => undefined }));
vi.mock("../gateway/gateway", () => ({ getBaseUrl: () => "https://api", getWebBaseUrl: () => "https://web", SECRET_KEY: "k" }));
vi.mock("../auth/authLabels", () => ({ authLabels: () => ({}) }));
vi.mock("../project/projectState", () => ({ getSelectedProject: () => ({ id: 7, name: "P" }) }));
vi.mock("../attachments/hostAttachmentDownload", () => ({ saveDialogUri: (name: string) => name }));
vi.mock("./canvasHostActions", () => ({ isLightTheme: () => false }));

import * as vscode from "vscode";
import { ModelStudioPanel } from "./modelStudioPanel";

interface PanelUnderTest {
  onMessage(m: Record<string, unknown>): Promise<void>;
  onDispose(): void;
}

const ctx = { subscriptions: [] as unknown[], secrets: { get: async () => "key" }, extension: { packageJSON: { version: "1.0.0" } } };

let dir: string;
let panel: PanelUnderTest;
let seq = 0;

/** Send one frame and answer the panel's response to it. */
async function send(type: string, payload: Record<string, unknown> = {}) {
  const id = `r${(seq += 1)}`;
  await panel.onMessage({ type, id, ...payload });
  const response = base.state.responses.find((r) => r.id === id);
  if (!response) throw new Error(`no response to ${type}`);
  return response as { ok: boolean; result?: Record<string, unknown>; error?: string };
}

const base64 = (text: string) => Buffer.from(text).toString("base64");

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "bf-studio-saves-"));
  base.state.responses.length = 0;
  ui.copies.length = 0;
  ui.showSaveDialog.mockReset();
  ui.showOpenDialog.mockReset();
  panel = ModelStudioPanel.open(ctx as never) as unknown as PanelUnderTest;
});

afterEach(() => {
  panel.onDispose();
  rmSync(dir, { recursive: true, force: true });
});

describe("Model Studio panel — streamed save to one file", () => {
  it("regression: saveFileOpen → saveFileChunk → saveFileClose writes the chosen local file", async () => {
    const target = path.join(dir, "model.gguf");
    ui.showSaveDialog.mockResolvedValue(vscode.Uri.file(target));
    const opened = await send("modelStudio.saveFileOpen", { filename: "model.gguf" });
    const sessionId = opened.result!.sessionId as string;
    expect(opened.ok).toBe(true);

    expect((await send("modelStudio.saveFileChunk", { sessionId, base64: base64("abc") })).ok).toBe(true);
    expect(await send("modelStudio.saveFileClose", { sessionId })).toMatchObject({ ok: true, result: { saved: true } });
    expect(readFileSync(target, "utf8")).toBe("abc");
    expect(readdirSync(dir)).toEqual(["model.gguf"]);
  });

  it("a dismissed save dialog answers saved: false", async () => {
    ui.showSaveDialog.mockResolvedValue(undefined);
    expect(await send("modelStudio.saveFileOpen", { filename: "model.gguf" })).toMatchObject({ ok: true, result: { saved: false } });
  });

  it("regression: a target that is not a file: URI is streamed to a temp file and copied over it on close", async () => {
    const remote = new (vscode.Uri as unknown as new (s: string, p: string, f: string) => vscode.Uri)("vscode-remote", "/home/me/model.gguf", "/home/me/model.gguf");
    ui.showSaveDialog.mockResolvedValue(remote);
    const opened = await send("modelStudio.saveFileOpen", { filename: "model.gguf" });
    expect(opened.ok).toBe(true);
    const sessionId = opened.result!.sessionId as string;
    await send("modelStudio.saveFileChunk", { sessionId, base64: base64("remote bytes") });

    expect(await send("modelStudio.saveFileClose", { sessionId })).toMatchObject({ ok: true, result: { saved: true } });
    expect(ui.copies).toEqual([{ from: expect.stringContaining("model.gguf.part-"), to: "/home/me/model.gguf", content: "remote bytes" }]);
    // The temp part file is removed once copied.
    expect(existsSync(ui.copies[0]!.from)).toBe(false);
  });

  it("regression: a panel closed while its save dialog was open leaks no part file and no handle", async () => {
    let choose: (uri: unknown) => void = () => undefined;
    ui.showSaveDialog.mockReturnValue(new Promise((resolve) => { choose = resolve; }));
    const open = vi.spyOn(fsPromises, "open");
    const id = "late";
    const pending = panel.onMessage({ type: "modelStudio.saveFileOpen", id, filename: "model.gguf" });

    panel.onDispose();
    choose(vscode.Uri.file(path.join(dir, "model.gguf")));
    await pending;
    open.mockRestore();

    expect(base.state.responses.find((r) => r.id === id)).toMatchObject({ ok: false, error: "The save was cancelled because Model Studio closed." });
    expect(open).not.toHaveBeenCalled();
    expect(readdirSync(dir)).toEqual([]);
  });

  it("an abort close removes the part file and keeps nothing", async () => {
    ui.showSaveDialog.mockResolvedValue(vscode.Uri.file(path.join(dir, "model.gguf")));
    const sessionId = (await send("modelStudio.saveFileOpen", { filename: "model.gguf" })).result!.sessionId as string;
    await send("modelStudio.saveFileChunk", { sessionId, base64: base64("tampered") });
    expect(await send("modelStudio.saveFileClose", { sessionId, abort: true })).toMatchObject({ ok: true, result: { saved: false } });
    expect(readdirSync(dir)).toEqual([]);
  });

  it("a chunk or close without a session is refused", async () => {
    expect(await send("modelStudio.saveFileChunk", { base64: base64("x") })).toMatchObject({ ok: false, error: "Nothing to save." });
    expect(await send("modelStudio.saveFileClose", {})).toMatchObject({ ok: false, error: "Nothing to save." });
  });
});

describe("Model Studio panel — folder save", () => {
  it("regression: one folder dialog, then each manifest file streams into it with its subfolders", async () => {
    ui.showOpenDialog.mockResolvedValue([vscode.Uri.file(dir)]);
    const opened = await send("modelStudio.saveFolderOpen");
    expect(ui.showOpenDialog).toHaveBeenCalledWith(expect.objectContaining({ canSelectFolders: true, canSelectFiles: false, canSelectMany: false }));
    const folderId = opened.result!.folderId as string;

    const file = await send("modelStudio.saveFolderFile", { folderId, path: "shards/model-00001.gguf" });
    const sessionId = file.result!.sessionId as string;
    await send("modelStudio.saveFileChunk", { sessionId, base64: base64("shard") });
    await send("modelStudio.saveFileClose", { sessionId });

    expect(statSync(path.join(dir, "shards")).isDirectory()).toBe(true);
    expect(readFileSync(path.join(dir, "shards", "model-00001.gguf"), "utf8")).toBe("shard");
  });

  it("regression: an unsafe manifest path is refused and nothing is created", async () => {
    ui.showOpenDialog.mockResolvedValue([vscode.Uri.file(dir)]);
    const folderId = (await send("modelStudio.saveFolderOpen")).result!.folderId as string;
    const refused = await send("modelStudio.saveFolderFile", { folderId, path: "../outside.gguf" });
    expect(refused).toMatchObject({ ok: false, error: "The file path ../outside.gguf cannot be saved: it leaves the chosen folder." });
    expect(readdirSync(dir)).toEqual([]);
  });

  it("regression: discard removes what the export created and keeps what was there", async () => {
    mkdirSync(path.join(dir, "mine"));
    ui.showOpenDialog.mockResolvedValue([vscode.Uri.file(dir)]);
    const folderId = (await send("modelStudio.saveFolderOpen")).result!.folderId as string;
    const sessionId = (await send("modelStudio.saveFolderFile", { folderId, path: "new/model.gguf" })).result!.sessionId as string;
    await send("modelStudio.saveFileChunk", { sessionId, base64: base64("half") });

    expect((await send("modelStudio.saveFolderDiscard", { folderId })).ok).toBe(true);
    expect(readdirSync(dir)).toEqual(["mine"]);
  });

  it("regression: closing the panel in the middle of a folder export leaves no half export", async () => {
    mkdirSync(path.join(dir, "mine"));
    ui.showOpenDialog.mockResolvedValue([vscode.Uri.file(dir)]);
    const folderId = (await send("modelStudio.saveFolderOpen")).result!.folderId as string;
    const done = (await send("modelStudio.saveFolderFile", { folderId, path: "shards/model-00001.gguf" })).result!.sessionId as string;
    await send("modelStudio.saveFileChunk", { sessionId: done, base64: base64("whole") });
    await send("modelStudio.saveFileClose", { sessionId: done });
    const half = (await send("modelStudio.saveFolderFile", { folderId, path: "shards/model-00002.gguf" })).result!.sessionId as string;
    await send("modelStudio.saveFileChunk", { sessionId: half, base64: base64("half") });

    panel.onDispose();
    await vi.waitFor(() => expect(readdirSync(dir)).toEqual(["mine"]));
  });

  it("regression: a completed folder export survives panel close", async () => {
    ui.showOpenDialog.mockResolvedValue([vscode.Uri.file(dir)]);
    const folderId = (await send("modelStudio.saveFolderOpen")).result!.folderId as string;
    for (const [rel, text] of [["shards/model-00001.gguf", "one"], ["shards/model-00002.gguf", "two"]] as const) {
      const sessionId = (await send("modelStudio.saveFolderFile", { folderId, path: rel })).result!.sessionId as string;
      await send("modelStudio.saveFileChunk", { sessionId, base64: base64(text) });
      await send("modelStudio.saveFileClose", { sessionId });
    }
    expect((await send("modelStudio.saveFolderClose", { folderId })).ok).toBe(true);

    panel.onDispose();
    // Let the dispose's abort-then-discard chain settle before looking.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(readFileSync(path.join(dir, "shards", "model-00001.gguf"), "utf8")).toBe("one");
    expect(readFileSync(path.join(dir, "shards", "model-00002.gguf"), "utf8")).toBe("two");
  });

  it("regression: a folder file with no folder id answers that the folder is no longer open", async () => {
    expect(await send("modelStudio.saveFolderFile", { path: "model.gguf" })).toMatchObject({
      ok: false,
      error: "That folder is no longer open for saving. Export again.",
    });
  });

  it("a dismissed folder dialog answers cancelled", async () => {
    ui.showOpenDialog.mockResolvedValue(undefined);
    expect(await send("modelStudio.saveFolderOpen")).toMatchObject({ ok: true, result: { cancelled: true } });
  });
});
