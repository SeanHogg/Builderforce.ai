import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The panel as VS Code's ext host builds it: once disposed, the `webview` getter
 * THROWS ("Webview is disposed"), while `postMessage` on an already-captured webview
 * just resolves false. A late post that re-reads `panel.webview` is the production crash.
 */
const host = vi.hoisted(() => {
  const state = {
    disposed: false,
    onDispose: undefined as undefined | (() => void),
    onMessage: undefined as undefined | ((m: unknown) => void),
    onViewState: undefined as undefined | ((e: { webviewPanel: { visible: boolean } }) => void),
    posted: [] as unknown[],
  };
  const webview = {
    html: "",
    cspSource: "",
    postMessage: async (message: unknown) => {
      if (state.disposed) return false;
      state.posted.push(message);
      return true;
    },
    onDidReceiveMessage: (listener: (m: unknown) => void) => {
      state.onMessage = listener;
      return { dispose: () => undefined };
    },
  };
  const panel = {
    get webview() {
      if (state.disposed) throw new Error("Webview is disposed");
      return webview;
    },
    iconPath: undefined as unknown,
    visible: true,
    reveal: () => undefined,
    onDidDispose: (listener: () => void) => {
      state.onDispose = listener;
      return { dispose: () => undefined };
    },
    onDidChangeViewState: (listener: (e: { webviewPanel: { visible: boolean } }) => void) => {
      state.onViewState = listener;
      return { dispose: () => undefined };
    },
    dispose: () => {
      state.disposed = true;
      state.onDispose?.();
    },
  };
  return { state, webview, panel };
});

/** The editor events the panel follows: each subscription is recorded so a test can fire it and see it disposed. */
const editorEvents = vi.hoisted(() => {
  type Listener = (e: unknown) => void;
  const listeners = new Map<string, Set<Listener>>();
  const on = (name: string) => (listener: Listener) => {
    const set = listeners.get(name) ?? listeners.set(name, new Set()).get(name)!;
    set.add(listener);
    return { dispose: () => { set.delete(listener); } };
  };
  return {
    listeners,
    fire: (name: string, e: unknown) => { for (const l of [...(listeners.get(name) ?? [])]) l(e); },
    count: () => [...listeners.values()].reduce((n, s) => n + s.size, 0),
    window: {
      onDidChangeTextEditorVisibleRanges: on("visible"),
      onDidChangeTextEditorSelection: on("selection"),
      onDidChangeActiveTextEditor: on("active"),
      activeTextEditor: undefined as unknown,
      visibleTextEditors: [] as unknown[],
    },
  };
});

vi.mock("vscode", () => ({
  commands: { executeCommand: vi.fn() },
  window: Object.assign(editorEvents.window, { createWebviewPanel: () => host.panel, showInformationMessage: vi.fn() }),
  ViewColumn: { Active: -1 },
  Uri: { joinPath: (...parts: unknown[]) => parts.join("/") },
  l10n: { t: (message: string) => message },
  workspace: { workspaceFolders: [] },
}));
vi.mock("./worldBoard", () => ({ projectBoard: vi.fn() }));
vi.mock("../agentWorld/worldRoomHost", () => ({ handleWorldRoomMessage: async () => false }));
const asked = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("./worldPlaceActions", () => ({ projectPlaceAction: vi.fn(), askWorldChat: asked }));
const gone = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("../audit/openAuditSource", () => ({ openAuditSource: vi.fn() }));
vi.mock("../gateway/gateway", () => ({ getBaseUrl: () => "https://api.example", SECRET_KEY: "key" }));
vi.mock("../diagnostics/errorReporter", () => ({ logLine: vi.fn(), reportExtensionError: vi.fn(async () => undefined), surfaceError: vi.fn() }));
vi.mock("./webviewBundleShell", () => ({ makeNonce: () => "n", renderBundleShell: () => "<html></html>" }));
vi.mock("./webviewHostBridge", () => ({
  handleSharedHostMessage: async () => false,
  postToWebview: (webview: { postMessage(m: unknown): Promise<boolean> } | undefined, msg: unknown) => {
    void webview?.postMessage(msg);
  },
  respondToWebview: (webview: { postMessage(m: unknown): Promise<boolean> } | undefined, id: string | undefined, ok: boolean, result?: unknown, error?: string) => {
    if (id) void webview?.postMessage({ type: "response", id, ok, result, ...(error ? { error } : {}) });
  },
}));
const surface = vi.hoisted(() => ({ leave: vi.fn(), switchTo: vi.fn(), handle: vi.fn(async (_msg: unknown) => undefined) }));
vi.mock("../workspace/workspaceSession", () => ({
  workspaceCanvasSession: async () => ({}), enterSession: async (_ctx: unknown, id: string, signedIn: boolean) => ({ id, durable: signedIn }), isFolderDraft: () => false,
}));
vi.mock("../workspace/workspaceSurface", () => ({
  // It leaves the session on every live surface, this panel's too (`workspaceSurface.leave.regression.test.ts`).
  leaveSessionEverywhere: async (...args: [unknown, string]) => { surface.leave(args[1]); await (gone as (...of: unknown[]) => Promise<undefined>)(...args); },
  WorkspaceSurface: class {
    handle = surface.handle;
    switchTo = surface.switchTo;
    leave = surface.leave;
    dispose = () => undefined;
  },
}));
vi.mock("./visualizationInitFrame", () => ({ asVisualizationFrame: (frame: unknown) => frame }));
const knowledge = vi.hoisted(() => ({
  post: undefined as undefined | ((msg: unknown) => void),
  handle: vi.fn<(call: unknown) => Promise<unknown>>(async () => "ok"),
  root: undefined as undefined | { rootId: string; title: string; rootPath: string; folderPath: string; rel: string },
}));
vi.mock("../knowledge/knowledgeBridge", () => ({
  setPendingKnowledgeFocus: () => undefined,
  KnowledgeBridge: class {
    constructor(opts: { post: (msg: unknown) => void }) {
      knowledge.post = opts.post;
    }
    handle = (call: unknown) => knowledge.handle(call);
    loadedRoot = () => knowledge.root;
    dispose = () => undefined;
  },
}));

import * as path from "node:path";
import { openAuditSource } from "../audit/openAuditSource";
import { surfaceError } from "../diagnostics/errorReporter";
import { AGENT_WORLD_OPEN_COMMIT } from "./agentWorldFrames";
import { projectBoard } from "./worldBoard";
import { EDITOR_FEED_MS, VisualizationPanel } from "./visualizationPanel";
import { KNOWLEDGE_CALL, KNOWLEDGE_EDITOR } from "../knowledge/knowledgeProtocol";

const ctx = { extensionUri: "ext" } as never;
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("VisualizationPanel after its panel is disposed", () => {
  beforeEach(async () => {
    host.state.disposed = false;
    host.state.posted = [];
    knowledge.handle.mockReset();
    await VisualizationPanel.open(ctx);
  });

  it("regression: a knowledge review event that outlives the panel does not throw 'Webview is disposed'", () => {
    host.panel.dispose();
    expect(() => knowledge.post?.({ type: "knowledge.event", stream: "s1" })).not.toThrow();
  });

  it("regression: a knowledge call answered after the panel closed replies on the captured webview", async () => {
    let finish: (value: unknown) => void = () => undefined;
    knowledge.handle.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    const respond = vi.spyOn(host.webview, "postMessage");
    host.state.onMessage?.({ type: KNOWLEDGE_CALL, id: "k1", op: "run" });
    await flush();
    host.panel.dispose();
    finish("report");
    await flush();
    expect(respond).toHaveBeenCalledWith(expect.objectContaining({ type: "response", id: "k1", ok: true }));
    respond.mockRestore();
  });

  it("regression: a message dispatched after teardown is dropped, never handed to the subclass", async () => {
    host.panel.dispose();
    host.state.onMessage?.({ type: KNOWLEDGE_CALL, id: "k2", op: "run" });
    await flush();
    expect(knowledge.handle).not.toHaveBeenCalled();
  });

  it("regression: an openKnowledge focus post on a panel VS Code already disposed does not throw", async () => {
    // The ext host marks the panel disposed (its `webview` getter throws) before our
    // dispose listener runs; the focus post must use the captured webview.
    host.state.disposed = true;
    await expect(VisualizationPanel.openKnowledge(ctx, { focus: [] } as never)).resolves.toBeUndefined();
    host.panel.dispose();
  });
});

describe("World command and message destinations", () => {
  afterEach(() => host.panel.dispose());

  it("surfaces a Git context import failure from Open on GitHub", async () => {
    host.state.disposed = false;
    const failure = new Error("Git context failed to load");
    vi.doMock("../git/gitContext", () => { throw failure; });
    try {
      await VisualizationPanel.open(ctx);
      host.state.onMessage?.({ type: AGENT_WORLD_OPEN_COMMIT, sha: "a".repeat(40) });
      await vi.waitFor(() => expect(surfaceError).toHaveBeenCalledWith(
        expect.any(Error),
        "webview:agentWorld",
        "The Agent World could not complete that action.",
      ));
      const [reported] = vi.mocked(surfaceError).mock.lastCall ?? [];
      expect(reported instanceof Error ? reported.cause ?? reported : reported).toBe(failure);
    } finally {
      vi.doUnmock("../git/gitContext");
    }
  });

  it("replays a native Changes file or work record and preserves its explicit editor action", async () => {
    host.state.disposed = false;
    host.state.posted = [];
    await VisualizationPanel.openPlace(ctx, { kind: "changes", path: "c:/project/src/a.ts" });
    host.state.onMessage?.({ type: "agentWorld.replay" });
    await flush();
    expect(host.state.posted.at(-1)).toMatchObject({ place: { kind: "changes", path: "c:/project/src/a.ts" } });
    const task = { id: 31, title: "Fix build" };
    await VisualizationPanel.openPlace(ctx, { kind: "work", record: { kind: "task", task } });
    host.state.onMessage?.({ type: "agentWorld.openRecord" });
    await flush();
    const vscode = await import("vscode");
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith("builderforce.startTaskSession", { kind: "task", task });
  });

  it.each([["k", true], [undefined, false]])("regression: a session is entered in the World itself (key: %s)", async (key, durable) => {
    host.state.disposed = false;
    host.state.posted = [];
    surface.switchTo.mockClear();
    const signed = { extensionUri: "ext", secrets: { get: async () => key } } as never;
    await VisualizationPanel.openPlace(signed, { kind: "work", record: { kind: "session", id: "s-1", title: "One" } });
    host.state.onMessage?.({ type: "canvas.navigate", path: "/create/s-2", onDevice: !durable });
    await flush();
    expect(surface.switchTo).toHaveBeenCalledExactlyOnceWith("room", { id: "s-2", durable });
    // The record it stood on is left, or it would stay in front.
    expect(host.state.posted.at(-1)).toMatchObject({ type: "agentWorld.place", place: null });
  });

  it("regression: what the address asks for goes with the session, and what it says to Brain goes to the host's chat", async () => {
    host.state.disposed = false;
    surface.switchTo.mockClear();
    asked.mockClear();
    const signed = { extensionUri: "ext", secrets: { get: async () => "k" } } as never;
    await VisualizationPanel.open(signed);
    host.state.onMessage?.({ type: "canvas.navigate", path: "/create/s-2?focus=mail&share=1" });
    await flush();
    expect(surface.switchTo).toHaveBeenLastCalledWith("room", expect.objectContaining({ id: "s-2", query: "focus=mail&share=1", focusId: "mail" }));
    expect(asked).not.toHaveBeenCalled();
    host.state.onMessage?.({ type: "canvas.navigate", path: "/create/s-2?prompt=Fix%20it" });
    await flush();
    expect(asked).toHaveBeenCalledExactlyOnceWith(signed, { text: "Fix it", send: true, sessionId: "s-2" });
  });

  it("regression: a deleted session is left, also where it was opened as a record", async () => {
    host.state.disposed = false;
    await VisualizationPanel.openPlace(ctx, { kind: "work", record: { kind: "session", id: "s-1", title: "One" } });
    host.state.posted = [];
    host.state.onMessage?.({ type: "session.gone", sessionId: "s-1" });
    await flush();
    expect(host.state.posted.at(-1)).toMatchObject({ type: "agentWorld.place", place: null });
    expect(gone).toHaveBeenCalledWith(ctx, "s-1");
    expect(surface.leave).toHaveBeenCalledExactlyOnceWith("s-1");
  });

  it("regression: a session's chat opens with its session", async () => {
    host.state.disposed = false;
    await VisualizationPanel.open(ctx);
    host.state.onMessage?.({ type: "agentWorld.openRecord", canvasOf: "s-9", chat: true });
    await flush();
    const vscode = await import("vscode");
    expect(vscode.commands.executeCommand).toHaveBeenLastCalledWith("builderforce.openCreationSessionItem", { id: "s-9", chat: true });
  });

  it("regression: signed out, a link to a session of the workspace asks the person to sign in, and the World stays where it is", async () => {
    host.state.disposed = false;
    surface.switchTo.mockClear();
    const vscode = await import("vscode");
    vi.mocked(vscode.window.showInformationMessage).mockClear();
    await VisualizationPanel.open({ extensionUri: "ext", secrets: { get: async () => undefined } } as never);
    host.state.onMessage?.({ type: "canvas.navigate", path: "/create/s-2" });
    await flush();
    expect(vscode.window.showInformationMessage).toHaveBeenCalledExactlyOnceWith("Sign in to open this session.", "Sign in");
    expect(surface.switchTo).not.toHaveBeenCalled();
  });

  it("regression: a tab asked for leaves the place the World is at, and one asked for before the page was up is not lost", async () => {
    host.state.disposed = false;
    await VisualizationPanel.openPlace(ctx, { kind: "changes", path: "a.ts" });
    await VisualizationPanel.openPlace(ctx, { kind: "sessions" });
    const replay = async () => {
      host.state.posted = [];
      host.state.onMessage?.({ type: "agentWorld.replay" });
      await flush();
      return (host.state.posted as { place?: { kind: string } }[]).flatMap(({ place }) => (place ? [place.kind] : []));
    };
    expect(await replay()).toEqual(["changes", "sessions"]);
    expect(await replay()).toEqual(["changes"]);
  });

  it("regression: the canvas's own page is the World's list of sessions, and any other address goes the way it always did", async () => {
    host.state.disposed = false;
    host.state.posted = [];
    surface.handle.mockClear();
    await VisualizationPanel.open(ctx);
    host.state.onMessage?.({ type: "canvas.navigate", path: "/create" });
    await flush();
    expect(host.state.posted.at(-1)).toMatchObject({ type: "agentWorld.place", place: { kind: "sessions" } });
    expect(surface.handle).not.toHaveBeenCalled();
    const page = { type: "canvas.navigate", path: "/marketplace" };
    host.state.onMessage?.(page);
    await flush();
    expect(surface.handle).toHaveBeenCalledExactlyOnceWith(page);
  });

  it("regression: an object opens on its own canvas, whatever place the World shows", async () => {
    host.state.disposed = false;
    await VisualizationPanel.openPlace(ctx, { kind: "needsYou" });
    host.state.onMessage?.({ type: "agentWorld.openRecord", canvasOf: "s-9" });
    await flush();
    const vscode = await import("vscode");
    expect(vscode.commands.executeCommand).toHaveBeenLastCalledWith("builderforce.openCreationSessionItem", { id: "s-9" });
    // It opens with that object selected.
    host.state.onMessage?.({ type: "agentWorld.openRecord", canvasOf: "s-9", focusId: "mail" });
    await flush();
    expect(vscode.commands.executeCommand).toHaveBeenLastCalledWith("builderforce.openCreationSessionItem", { id: "s-9", focusId: "mail" });
  });

  it("opens audit findings in their original revision and clears the archived source on a graph deep link", async () => {
    host.state.disposed = false;
    host.state.posted = [];
    const report = { current: { source: { commit: "a".repeat(40) } } };
    await VisualizationPanel.openPlace(ctx, { kind: "audit", codeAnalysis: report as never });
    expect(host.state.posted.at(-1)).toMatchObject({ type: "agentWorld.place", place: { kind: "audit", codeAnalysis: report } });
    const message = { type: "audit.source", location: { path: "src/a.ts", startLine: 3 }, commit: "a".repeat(40) };
    host.state.onMessage?.(message);
    await flush();
    expect(openAuditSource).toHaveBeenCalledWith(message.location, message.commit);
    await VisualizationPanel.openKnowledge(ctx, { focus: [] } as never);
    expect(host.state.posted.at(-2)).toMatchObject({ type: "agentWorld.place", place: null });
    vi.mocked(openAuditSource).mockClear();
    host.state.onMessage?.(message);
    await flush();
    expect(openAuditSource).not.toHaveBeenCalled();
  });

  it("allows board updates only for the currently opened project", async () => {
    host.state.disposed = false;
    await VisualizationPanel.openPlace(ctx, { kind: "board", project: { id: 2, name: "Two" } });
    const move = { type: "agentWorld.board", id: "b1", projectId: 1, action: "move", status: "done", taskId: 4 };
    host.state.onMessage?.(move);
    await flush();
    expect(projectBoard).not.toHaveBeenCalled();
    expect(host.state.posted.at(-1)).toMatchObject({ id: "b1", ok: false });
    host.state.onMessage?.({ ...move, projectId: 2 });
    await flush();
    expect(projectBoard).toHaveBeenCalledWith(ctx, 2, expect.objectContaining({ taskId: 4, status: "done" }));
  });

  it("retains the selected project across health, board, and a startup replay", async () => {
    host.state.disposed = false;
    host.state.posted = [];
    const project = { id: 7, name: "Seven" };
    await VisualizationPanel.openPlace(ctx, { kind: "health", project });
    const posted = () => host.state.posted.at(-1);
    expect(posted()).toMatchObject({ type: "agentWorld.place", place: { kind: "health", project }, labels: { "p360.title": expect.any(String) } });
    host.state.onMessage?.({ type: "page.action", action: { kind: "board" } });
    await flush();
    expect(posted()).toMatchObject({ place: { kind: "health" } });
    host.state.onMessage?.({ type: "p360.action", action: { kind: "board" } });
    await flush();
    expect(posted()).toMatchObject({ place: { kind: "board", project } });
    const next = { id: 8, name: "Eight" };
    await VisualizationPanel.openPlace(ctx, { kind: "backlog", project: next });
    host.state.posted = [];
    host.state.onMessage?.({ type: "agentWorld.replay" });
    await flush();
    expect(posted()).toMatchObject({ place: { kind: "backlog", project: next }, labels: { "list.refresh": expect.any(String) } });
    host.state.onMessage?.({ type: "page.action", action: { kind: "open-360" } });
    await flush();
    expect(posted()).toMatchObject({ place: { kind: "health", project: next } });
  });

  it("regression: Insights open without a project, and turn into the project's once one is chosen", async () => {
    host.state.disposed = false;
    await VisualizationPanel.openInsights(ctx);
    const posted = () => host.state.posted.at(-1);
    expect(posted()).toMatchObject({ type: "agentWorld.place", place: { kind: "health" }, labels: { "p360.title": expect.any(String) } });
    expect(posted()).not.toHaveProperty("place.project");
    // Its door in the World does the same.
    host.state.onMessage?.({ type: "agentWorld.place", kind: "health" });
    await flush();
    expect(posted()).not.toHaveProperty("place.project");
    const project = { id: 7, name: "Seven" };
    VisualizationPanel.projectChanged(project);
    expect(posted()).toMatchObject({ place: { kind: "health", project } });
    VisualizationPanel.projectChanged(undefined);
    expect(posted()).toMatchObject({ place: null });
  });

  it("regression: a former sidebar section opens as a place with its own labels, with no project selected", async () => {
    host.state.disposed = false;
    await VisualizationPanel.openPlace(ctx, { kind: "needsYou" });
    expect(host.state.posted.at(-1)).toMatchObject({ type: "agentWorld.place", place: { kind: "needsYou" } });
    // Clicked in the World: the host opens it with the strings its page needs.
    host.state.onMessage?.({ type: "agentWorld.place", kind: "knowledge" });
    await flush();
    expect(host.state.posted.at(-1)).toMatchObject({ place: { kind: "knowledge", section: "evermind" }, labels: { "ev.enableCta": expect.any(String) } });
    const before = host.state.posted.length;
    host.state.onMessage?.({ type: "agentWorld.place", kind: "constructor" });
    await flush();
    expect(host.state.posted).toHaveLength(before);
  });

  it("gives its parts the messages they own, tells them when it is hidden, and disposes them", async () => {
    host.state.disposed = false;
    const part = { handle: vi.fn(async (msg: { type: string }) => msg.type === "mine"), setVisible: vi.fn(), dispose: vi.fn() };
    VisualizationPanel.useParts((link) => { link.post({ type: "made" }); return [part]; });
    try {
      await VisualizationPanel.open(ctx);
      expect(host.state.posted.at(-1)).toEqual({ type: "made" });
      host.state.onMessage?.({ type: "mine" });
      await flush();
      expect(part.handle).toHaveBeenCalledWith({ type: "mine" });
      host.state.onViewState?.({ webviewPanel: { visible: false } });
      expect(part.setVisible).toHaveBeenCalledWith(false);
      host.panel.dispose();
      expect(part.dispose).toHaveBeenCalledOnce();
    } finally {
      VisualizationPanel.useParts(() => []);
    }
  });
});

describe("VisualizationPanel editor feed (knowledge.editor)", () => {
  const rootPath = path.resolve("/ws/app").replace(/\\/g, "/");
  const editorAt = (fsPath: string, first: number, last: number, cursor: number) => ({
    document: { uri: { scheme: "file", fsPath } },
    visibleRanges: [{ start: { line: first }, end: { line: last } }],
    selection: { active: { line: cursor } },
  });
  const inRoot = (rel: string, first: number, last: number, cursor: number) => editorAt(path.join(rootPath, rel), first, last, cursor);
  const editorFrames = () => host.state.posted.filter((m) => (m as { type?: string }).type === KNOWLEDGE_EDITOR);

  beforeEach(async () => {
    vi.useFakeTimers();
    host.state.disposed = false;
    knowledge.root = { rootId: "r1", title: "app", rootPath, folderPath: rootPath, rel: "" };
    await VisualizationPanel.open(ctx);
    // The feed's first look (no editor yet) settles before each test starts from a clean slate.
    vi.advanceTimersByTime(EDITOR_FEED_MS);
    host.state.posted = [];
  });

  afterEach(() => {
    if (!host.state.disposed) host.panel.dispose();
    vi.useRealTimers();
  });

  it("posts ONE trailing frame per window, carrying the last editor state in it (root-relative, 1-based)", () => {
    editorEvents.fire("visible", { textEditor: inRoot("src/a.ts", 0, 30, 4) });
    editorEvents.fire("selection", { textEditor: inRoot("src/a.ts", 10, 40, 12) });
    vi.advanceTimersByTime(EDITOR_FEED_MS - 1);
    expect(editorFrames()).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(editorFrames()).toEqual([{ type: KNOWLEDGE_EDITOR, rootId: "r1", path: "src/a.ts", firstLine: 11, lastLine: 41, cursorLine: 13 }]);
  });

  it("posts nothing for a file outside the loaded root, nor a repeat of the last frame", () => {
    editorEvents.fire("visible", { textEditor: editorAt(path.resolve("/elsewhere/b.ts"), 0, 10, 0) });
    vi.advanceTimersByTime(EDITOR_FEED_MS);
    expect(editorFrames()).toEqual([]);
    editorEvents.fire("visible", { textEditor: inRoot("src/a.ts", 0, 10, 0) });
    vi.advanceTimersByTime(EDITOR_FEED_MS);
    editorEvents.fire("selection", { textEditor: inRoot("src/a.ts", 0, 10, 0) });
    vi.advanceTimersByTime(EDITOR_FEED_MS);
    expect(editorFrames()).toHaveLength(1);
  });

  it("stops listening while the panel is hidden", () => {
    host.state.onViewState?.({ webviewPanel: { visible: false } });
    expect(editorEvents.count()).toBe(0);
    host.state.onViewState?.({ webviewPanel: { visible: true } });
    expect(editorEvents.count()).toBe(3);
  });

  it("disposes its listeners and its pending post with the panel", () => {
    editorEvents.fire("visible", { textEditor: inRoot("src/a.ts", 0, 30, 4) });
    host.panel.dispose();
    expect(editorEvents.count()).toBe(0);
    vi.advanceTimersByTime(EDITOR_FEED_MS);
    expect(editorFrames()).toEqual([]);
  });
});
