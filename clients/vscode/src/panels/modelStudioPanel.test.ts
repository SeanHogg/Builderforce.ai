import { beforeEach, describe, expect, it, vi } from "vitest";

/** The panel base, reduced to what the Model Studio panel uses: a post log, a reveal count and the message pump. */
const base = vi.hoisted(() => {
  const state = { posted: [] as unknown[], reveals: 0, responses: [] as unknown[], created: 0 };
  class WebviewPanelBase {
    protected readonly panel = { reveal: () => { state.reveals += 1; } };
    protected readonly ctx: unknown;
    constructor(ctx: unknown) {
      this.ctx = ctx;
      state.created += 1;
    }
    protected post(msg: unknown): void { state.posted.push(msg); }
    protected respond(id: string | undefined, ok: boolean, result?: unknown, error?: string): void { state.responses.push({ id, ok, result, error }); }
    protected get isDisposed(): boolean { return false; }
    /** The real base's teardown (`panel.onDidDispose`), reduced to the subclass hook. */
    dispose(): void { (this as { onDispose?: () => void }).onDispose?.(); }
  }
  return { state, WebviewPanelBase };
});

const registered = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>());

vi.mock("vscode", () => ({
  commands: { registerCommand: (id: string, fn: (...args: unknown[]) => unknown) => { registered.set(id, fn); return { dispose: () => undefined }; } },
  window: { showSaveDialog: vi.fn() },
  workspace: { workspaceFolders: undefined, fs: { writeFile: vi.fn() } },
  env: { language: "en" },
  l10n: { t: (s: string) => s },
}));
vi.mock("./webviewShared", () => ({ WebviewPanelBase: base.WebviewPanelBase }));
/** The active workspace role the host reads for the role frame (undefined = unknown); `read` overrides it with a pending read. */
const workspaceRole = vi.hoisted(() => ({ current: undefined as string | undefined, read: undefined as (() => Promise<string | undefined>) | undefined }));
/** The session-change listeners the panel registered (a workspace switch fires them). */
const sessionListeners = vi.hoisted(() => [] as Array<(change: string) => void>);
vi.mock("../bfApi", () => ({
  getTenantJwt: async () => "jwt",
  activeWorkspaceRole: async () => (workspaceRole.read ? workspaceRole.read() : workspaceRole.current),
  onSessionChange: (listener: (change: string) => void) => { sessionListeners.push(listener); },
}));
vi.mock("../gateway/gateway", () => ({ getBaseUrl: () => "https://api", getWebBaseUrl: () => "https://web", SECRET_KEY: "k" }));
vi.mock("../auth/authLabels", () => ({ authLabels: () => ({}) }));
vi.mock("../project/projectState", () => ({ getSelectedProject: () => ({ id: 7, name: "P" }) }));
vi.mock("../attachments/hostAttachmentDownload", () => ({ saveDialogUri: (name: string) => name }));
vi.mock("./canvasHostActions", () => ({ isLightTheme: () => false }));

import { ModelStudioPanel, registerModelStudio } from "./modelStudioPanel";

const ctx = {
  subscriptions: [] as unknown[],
  secrets: { get: async () => "key" },
  extension: { packageJSON: { version: "1.0.0" } },
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const ofType = (type: string) => base.state.posted.filter((msg) => (msg as { type?: string }).type === type);
const lastInit = () => ofType("init").at(-1);
const lastRole = () => ofType("modelStudio.role").at(-1);
const currentPanel = () => (ModelStudioPanel as unknown as { current: { onMessage(m: unknown): Promise<void> } }).current;

beforeEach(() => {
  base.state.posted.length = 0;
  base.state.responses.length = 0;
  workspaceRole.read = undefined;
});

describe("builderforce.openModelStudio", () => {
  it("opens coaching without reading a token, project, Teach recordings or network role", async () => {
    const get = vi.fn();
    const recommend = vi.fn().mockResolvedValue("2");
    const panel = ModelStudioPanel.coached({ ...ctx, secrets: { get } } as never, { id: "local", label: "BFI", recommend });
    const pump = panel as unknown as { onMessage(m: unknown): Promise<void> };
    await pump.onMessage({ type: "ready" });
    expect(lastInit()).toMatchObject({ signedIn: false, token: null, project: undefined, trainingCoach: { id: "local", label: "BFI" } });
    expect(get).not.toHaveBeenCalled();
    expect(lastRole()).toBeUndefined();
    await pump.onMessage({ type: "modelStudio.coach", id: "c", summary: "{}" });
    expect(recommend).toHaveBeenCalledWith("{}");
    await pump.onMessage({ type: "modelStudio.teachRows", id: "r" });
    expect(base.state.responses.at(-1)).toMatchObject({ result: [] });
  });
  it("regression: openModelStudio opens the modelStudio view with the requested tab", async () => {
    registerModelStudio(ctx as never, async () => []);
    const open = registered.get("builderforce.openModelStudio");
    expect(open).toBeDefined();
    open!({ tab: "datasets" });
    // The webview's `ready` is what pulls the init frame.
    await currentPanel().onMessage({ type: "ready" });
    expect(lastInit()).toMatchObject({ type: "init", view: "modelStudio", modelStudioTab: "datasets", project: { id: 7 } });
  });

  it("a second open reveals the same panel on the new tab", async () => {
    const created = base.state.created;
    const reveals = base.state.reveals;
    registered.get("builderforce.openModelStudio")!({ tab: "train" });
    await flush();
    expect(base.state.created).toBe(created);
    expect(base.state.reveals).toBe(reveals + 1);
    expect(lastInit()).toMatchObject({ view: "modelStudio", modelStudioTab: "train" });
  });

  it("answers modelStudio.teachRows from the bound Teach source", async () => {
    const rows = [{ instruction: "File an expense", input: "Excel", output: "1. Open", group: "sk-1" }];
    ModelStudioPanel.useTeachRows(async () => rows);
    await currentPanel().onMessage({ type: "modelStudio.teachRows", id: "r1" });
    expect(base.state.responses.at(-1)).toEqual({ id: "r1", ok: true, result: rows, error: undefined });
  });

  it("regression: the role frame carries the active workspace role, so the Studio can disable a viewer's Evaluate", async () => {
    workspaceRole.current = "viewer";
    await currentPanel().onMessage({ type: "ready" });
    await flush();
    expect(lastRole()).toEqual({ type: "modelStudio.role", tenantRole: "viewer" });
    expect(lastInit()).not.toHaveProperty("tenantRole");
    workspaceRole.current = undefined;
  });

  it("regression: an unknown role sends no tenantRole (the Studio leaves Evaluate enabled)", async () => {
    workspaceRole.current = undefined;
    await currentPanel().onMessage({ type: "ready" });
    await flush();
    expect(lastRole()).toEqual({ type: "modelStudio.role" });
    expect(lastInit()).not.toHaveProperty("tenantRole");
  });
});

describe("the Model Studio role frame", () => {
  it("regression: init is posted before the role resolves — it never waits on the network", async () => {
    let resolveRole: (role: string | undefined) => void = () => undefined;
    workspaceRole.read = () => new Promise((resolve) => { resolveRole = resolve; });
    await currentPanel().onMessage({ type: "ready" });
    await flush();
    expect(lastInit()).toMatchObject({ type: "init", view: "modelStudio" });
    expect(ofType("modelStudio.role")).toEqual([]);

    resolveRole("viewer");
    await flush();
    expect(lastRole()).toEqual({ type: "modelStudio.role", tenantRole: "viewer" });
    expect(base.state.posted.indexOf(lastInit())).toBeLessThan(base.state.posted.indexOf(lastRole()));
  });

  it("regression: a workspace switch re-sends the role to the open Studio", async () => {
    workspaceRole.current = "viewer";
    expect(sessionListeners.length).toBeGreaterThan(0);
    workspaceRole.current = "developer";
    for (const listener of sessionListeners) listener("workspace");
    await flush();
    expect(lastRole()).toEqual({ type: "modelStudio.role", tenantRole: "developer" });
    expect(ofType("init")).toEqual([]);
    workspaceRole.current = undefined;
  });
});

describe("modelStudio.localEval", () => {
  it("answers with the bound evaluator's outcome, handing it the request untouched", async () => {
    const outcome = { ok: true, record: { artifactId: "a" }, post: { datasetId: "ds-1" } };
    const evaluate = vi.fn(async () => outcome);
    ModelStudioPanel.useLocalEvaluator({ evaluate } as never);
    const request = { jobId: "job-1", artifactId: "a", evalRows: [] };
    await currentPanel().onMessage({ type: "modelStudio.localEval", id: "e1", request });
    expect(evaluate).toHaveBeenCalledWith(request, expect.any(AbortSignal));
    expect(base.state.responses.at(-1)).toEqual({ id: "e1", ok: true, result: outcome, error: undefined });
  });

  it("closing the panel aborts the run in flight, and its settled refusal still answers", async () => {
    let captured: AbortSignal | undefined;
    let resolveRun: (outcome: unknown) => void = () => undefined;
    const evaluate = vi.fn((_request: unknown, signal?: AbortSignal) => {
      captured = signal;
      return new Promise((resolve) => { resolveRun = resolve; });
    });
    ModelStudioPanel.useLocalEvaluator({ evaluate } as never);
    const open = ModelStudioPanel as unknown as { current: { dispose(): void; onMessage(m: unknown): Promise<void> } };
    const pending = open.current.onMessage({ type: "modelStudio.localEval", id: "e5", request: { jobId: "job-1" } });
    expect(captured).toBeDefined();
    expect(captured!.aborted).toBe(false);
    open.current.dispose();
    expect(captured!.aborted).toBe(true);
    resolveRun({ ok: false, code: "cancelled" });
    await pending;
    expect(base.state.responses.at(-1)).toEqual({ id: "e5", ok: true, result: { ok: false, code: "cancelled" }, error: undefined });
    ModelStudioPanel.useLocalEvaluator(undefined);
    // The disposed panel dropped itself from `current`: re-open for any later test.
    registered.get("builderforce.openModelStudio")!({});
    await flush();
  });

  it("a refusal is data in the answer, never a bridge error", async () => {
    ModelStudioPanel.useLocalEvaluator({ evaluate: async () => ({ ok: false, code: "digest_mismatch" }) } as never);
    await currentPanel().onMessage({ type: "modelStudio.localEval", id: "e2", request: { jobId: "job-1" } });
    expect(base.state.responses.at(-1)).toEqual({ id: "e2", ok: true, result: { ok: false, code: "digest_mismatch" }, error: undefined });
  });

  it("with no evaluator bound the request still answers, as engine_unavailable", async () => {
    ModelStudioPanel.useLocalEvaluator(undefined);
    await currentPanel().onMessage({ type: "modelStudio.localEval", id: "e3", request: { jobId: "job-1" } });
    expect(base.state.responses.at(-1)).toEqual({ id: "e3", ok: true, result: { ok: false, code: "engine_unavailable" }, error: undefined });
  });

  it("a thrown evaluator failure is a bridge error", async () => {
    ModelStudioPanel.useLocalEvaluator({ evaluate: async () => { throw new Error("boom"); } } as never);
    await currentPanel().onMessage({ type: "modelStudio.localEval", id: "e4", request: { jobId: "job-1" } });
    expect(base.state.responses.at(-1)).toMatchObject({ id: "e4", ok: false, error: "boom" });
    ModelStudioPanel.useLocalEvaluator(undefined);
  });
});
