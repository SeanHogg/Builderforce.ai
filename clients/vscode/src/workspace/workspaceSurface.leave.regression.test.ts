/** A surface whose session was deleted is in no session. */
import { beforeEach, expect, it, vi } from "vitest";

vi.mock("vscode", () => ({
  window: { onDidChangeActiveColorTheme: () => ({ dispose() {} }) }, l10n: { t: (s: string) => s },
  EventEmitter: class { event = () => ({ dispose() {} }); fire(): void {} dispose(): void {} },
}));
type Built = { session?: { id: string } } | undefined;
const h = vi.hoisted(() => ({
  init: vi.fn(async (_ctx: unknown, _opts: { session?: { id: string } }): Promise<Built> => undefined),
  /** Each panel's notes, in the order they were begun. */
  notes: [] as string[][],
}));
vi.mock("./workspaceInit", () => ({ buildWorkspaceInit: h.init }));
vi.mock("./workspaceDraft", () => ({ WorkspaceDraft: class { dispose(): void {} handle = async () => false; } }));
vi.mock("./openSession", () => ({
  onOpenSession: () => ({ dispose() {} }),
  sessionNote: () => {
    const note: string[] = [];
    h.notes.push(note);
    return ({ id }: { id: string }) => { note.push(id); };
  },
}));
vi.mock("./sessionGone", () => ({ sessionGone: vi.fn(async () => undefined) }));
vi.mock("./workspaceFailoverHandlers", () => ({ handleFailoverMessage: vi.fn() }));
vi.mock("./workspacePreferenceHandlers", () => ({ handlePreferenceMessage: vi.fn() }));
vi.mock("./workspaceModelHandlers", () => ({ handleModelMessage: vi.fn() }));
vi.mock("./workspaceOpenHandlers", () => ({ handleOpenMessage: vi.fn() }));
vi.mock("./workspaceRequestHandlers", () => ({ handleRequestMessage: vi.fn() }));
vi.mock("./workspaceRunHandlers", () => ({ handleRunMessage: vi.fn() }));
vi.mock("./workspaceEnvironmentHandlers", () => ({ handleEnvironmentMessage: vi.fn(), launcherEnvironmentsFrame: vi.fn() }));
vi.mock("../composerCommands/launcherEnvironments", () => ({ registerLauncherEnvironments: vi.fn() }));
vi.mock("../composerCommands/launcherEnvironmentText", () => ({ launcherEnvironmentText: vi.fn() }));
vi.mock("../context/editorContext", () => ({ getEditorContext: vi.fn(), watchEditorContext: () => ({ dispose() {} }) }));
vi.mock("../git/gitChanges", () => ({ detectPendingChanges: vi.fn(), watchPendingChanges: () => ({ dispose() {} }) }));
vi.mock("../panels/pageEngineBridge", () => ({ hostPageEngines: { attach: () => () => undefined } }));
vi.mock("../panels/webviewHostBridge", () => ({ postToWebview: vi.fn(), respondToWebview: vi.fn() }));
vi.mock("../tools/localFetchProxy", () => ({ LocalFetchProxy: class { dispose(): void {} } }));
vi.mock("../diagnostics/errorReporter", () => ({ logLine: vi.fn() }));

import { sessionGone } from "./sessionGone";
import { WorkspaceSurface } from "./workspaceSurface";

const ctx = { secrets: {} } as never;
const surfaceOn = (id: string, durable = true) => new WorkspaceSurface(ctx, { webview: {}, owner: {} } as never, { id, title: id, durable }, "room");
beforeEach(() => { vi.clearAllMocks(); h.notes.length = 0; });

it("regression: a surface in the deleted session draws the whole World, and one in another stays", async () => {
  const surface = surfaceOn("s1");
  surface.leave("s2");
  expect(h.init).not.toHaveBeenCalled();
  surface.leave("s1");
  await vi.waitFor(() => expect(h.init).toHaveBeenCalledOnce());
  expect(h.init.mock.lastCall![1].session).toBeUndefined();
  surface.dispose();
});

it("regression: a session deleted in an editor tab is forgotten by the window", async () => {
  const surface = surfaceOn("s1");
  await surface.handle({ type: "session.gone", sessionId: "s1" } as never);
  expect(sessionGone).toHaveBeenCalledExactlyOnceWith(ctx, "s1");
  surface.dispose();
});

it.each([{ what: "saved session", durable: true }, { what: "draft", durable: false }])("regression: every panel on a deleted $what leaves it, not only the one it was deleted in", async ({ durable }) => {
  const surfaces = [surfaceOn("s1", durable), surfaceOn("s1", durable), surfaceOn("s2")];
  await surfaces[0]!.handle({ type: "session.gone", sessionId: "s1" } as never);
  expect(h.init.mock.calls.map(([, { session }]) => session)).toEqual([undefined, undefined]);
  // What they are drawn with from now on.
  for (const surface of surfaces) surface.refresh();
  expect(h.init.mock.calls.slice(2).map(([, { session }]) => session?.id)).toEqual([undefined, undefined, "s2"]);
  for (const surface of surfaces) surface.dispose();
});

it("regression: a panel pointed again at its own session tells the window so, and one only redrawn does not", async () => {
  h.init.mockResolvedValueOnce({ session: { id: "s1" } }).mockResolvedValueOnce({ session: { id: "s1" } });
  const surface = surfaceOn("s1");
  surface.refresh();
  await vi.waitFor(() => expect(h.notes).toEqual([["s1"]]));
  surface.switchTo("room", { id: "s1", title: "s1", durable: true });
  await vi.waitFor(() => expect(h.notes).toEqual([["s1"], ["s1"]]));
  surface.refresh();
  expect(h.notes).toHaveLength(2);
  surface.dispose();
});
