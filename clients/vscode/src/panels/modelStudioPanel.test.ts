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
vi.mock("../bfApi", () => ({ getTenantJwt: async () => "jwt" }));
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

beforeEach(() => {
  base.state.posted.length = 0;
  base.state.responses.length = 0;
});

describe("builderforce.openModelStudio", () => {
  it("regression: openModelStudio opens the modelStudio view with the requested tab", async () => {
    registerModelStudio(ctx as never, async () => []);
    const open = registered.get("builderforce.openModelStudio");
    expect(open).toBeDefined();
    open!({ tab: "datasets" });
    // The webview's `ready` is what pulls the init frame.
    const panel = (ModelStudioPanel as unknown as { current: { onMessage(m: unknown): Promise<void> } }).current;
    await panel.onMessage({ type: "ready" });
    expect(base.state.posted.at(-1)).toMatchObject({ type: "init", view: "modelStudio", modelStudioTab: "datasets", project: { id: 7 } });
  });

  it("a second open reveals the same panel on the new tab", async () => {
    const created = base.state.created;
    const reveals = base.state.reveals;
    registered.get("builderforce.openModelStudio")!({ tab: "train" });
    await flush();
    expect(base.state.created).toBe(created);
    expect(base.state.reveals).toBe(reveals + 1);
    expect(base.state.posted.at(-1)).toMatchObject({ view: "modelStudio", modelStudioTab: "train" });
  });

  it("answers modelStudio.teachRows from the bound Teach source", async () => {
    const rows = [{ instruction: "File an expense", input: "Excel", output: "1. Open", group: "sk-1" }];
    ModelStudioPanel.useTeachRows(async () => rows);
    const panel = (ModelStudioPanel as unknown as { current: { onMessage(m: unknown): Promise<void> } }).current;
    await panel.onMessage({ type: "modelStudio.teachRows", id: "r1" });
    expect(base.state.responses.at(-1)).toEqual({ id: "r1", ok: true, result: rows, error: undefined });
  });
});
