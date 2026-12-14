import type { ExtensionContext } from "vscode";
import { expect, it, vi } from "vitest";
import { Project360Panel } from "./project360Panel";
import { ProjectPagePanel } from "./projectPagePanel";

const ports = vi.hoisted(() => ({
  post: vi.fn(), action: vi.fn(), token: vi.fn(),
  receive: undefined as ((msg: unknown) => Promise<void>) | undefined,
}));
vi.mock("./webviewShared", () => ({
  WebviewPanelBase: class {
    constructor(readonly ctx: ExtensionContext) {
      ports.receive = (msg) => this.onMessage(msg);
    }
    onMessage(_msg: unknown): Promise<void> { throw new Error("Missing panel message handler"); }
    onDidBecomeVisible() {}
    post = ports.post;
  },
}));
vi.mock("vscode", () => ({
  workspace: { workspaceFolders: [{}] }, commands: { executeCommand: ports.action },
  l10n: { t: (text: string) => text },
}));
vi.mock("../bfApi", () => ({ getTenantJwt: ports.token }));
vi.mock("../gateway/gateway", () => ({ getBaseUrl: () => "https://example.test", SECRET_KEY: "key" }));
vi.mock("../workspace/openWorkspace", () => ({ openWorkspace: vi.fn() }));
vi.mock("../auth/authLabels", () => ({ authLabels: () => ({ auth: "Sign in" }) }));

it("routes project init and actions to their own views and mints tokens only for signed-in projects", async () => {
  const get = vi.fn().mockResolvedValueOnce(undefined).mockResolvedValueOnce("key");
  const ctx = { secrets: { get } } as unknown as ExtensionContext;
  ports.token.mockResolvedValue("jwt");
  Project360Panel.open(ctx, 1, "One");
  await ports.receive!({ type: "ready" });
  expect(ports.post).toHaveBeenLastCalledWith(expect.objectContaining({
    view: "project360", token: null, signedIn: false, project: { id: 1, name: "One" },
    labels: expect.objectContaining({ auth: "Sign in", "p360.title": expect.any(String) }),
  }));
  expect(ports.token).not.toHaveBeenCalled();
  await ports.receive!({ type: "page.action", action: { kind: "board" } });
  expect(ports.action).not.toHaveBeenCalled();
  await ports.receive!({ type: "p360.action", action: { kind: "board" } });
  expect(ports.action).toHaveBeenLastCalledWith("builderforce.openBoard");

  ProjectPagePanel.open(ctx, "backlog", 2, "Two");
  await ports.receive!({ type: "ready" });
  expect(ports.post).toHaveBeenLastCalledWith(expect.objectContaining({
    view: "backlog", token: "jwt", signedIn: true, project: { id: 2, name: "Two" },
    labels: expect.objectContaining({ auth: "Sign in", "list.refresh": expect.any(String) }),
  }));
  expect(ports.token).toHaveBeenCalledWith(ctx.secrets);
  await ports.receive!({ type: "page.action", action: { kind: "open-360" } });
  expect(ports.action).toHaveBeenLastCalledWith("builderforce.openProject360");
});
