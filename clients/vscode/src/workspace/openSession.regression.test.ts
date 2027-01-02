import { beforeEach, expect, it, vi } from "vitest";

/* regression: the sidebar's chat could not tell which session is open, so nothing it says could be done there. */

const api = vi.hoisted(() => ({ tenantId: 7 as number | undefined, denied: false, list: vi.fn() }));
vi.mock("vscode", () => ({ l10n: { t: (text: string) => text } }));
vi.mock("../bfApi", () => ({ listCreationSessions: api.list, workspaceTenantId: () => api.tenantId }));
vi.mock("../tools/capabilityContext", () => ({ currentCapabilityInputs: () => ({}) }));
vi.mock("../tools/capabilityStates", () => ({ networkDenied: () => api.denied }));
vi.mock("../diagnostics/errorReporter", () => ({ reportExtensionError: vi.fn() }));

const ctx = { secrets: {}, workspaceState: { get: () => "s2" } } as never;
const session = (id: string, patch: object = {}) => ({ id, title: "Creation Session", durable: true, tenantId: 7, ...patch });
/** A window of its own: what it is in is kept for as long as it is open. */
async function aWindow() {
  vi.resetModules();
  return import("./openSession");
}

beforeEach(() => {
  Object.assign(api, { tenantId: 7, denied: false });
  api.list.mockReset().mockResolvedValue([{ id: "s1", title: "Launch plan", status: "active" }, { id: "s2", title: "Mine", status: "active" }]);
});

it("regression: it is the session a panel last went to, by its present name", async () => {
  const { sessionNote, openSessionNow } = await aWindow();
  const world = sessionNote(), tab = sessionNote();
  tab(session("s2"));
  world(session("s1"));
  // The tab is drawn again on the session it was on: the person has not gone back to it.
  tab(session("s2"));
  expect(await openSessionNow(ctx)).toMatchObject({ id: "s1", title: "Launch plan", durable: true });
});

it("regression: a panel pointed again at the session it is on makes that the open one", async () => {
  const { sessionNote, openSessionNow } = await aWindow();
  sessionNote()(session("s2"));
  sessionNote()(session("s1"));
  // The first panel's new note (`WorkspaceSurface.switchTo`).
  sessionNote()(session("s2"));
  expect(await openSessionNow(ctx)).toMatchObject({ id: "s2" });
});

it("regression: with no board opened yet it is the one this folder comes back to, and null when there is none", async () => {
  const { openSessionNow } = await aWindow();
  expect(await openSessionNow(ctx)).toMatchObject({ id: "s2", title: "Mine" });
  api.list.mockResolvedValue([]);
  expect(await openSessionNow(ctx)).toBeNull();
});

it("regression: a session of the workspace the person left is not the open one", async () => {
  const { sessionNote, openSessionNow } = await aWindow();
  sessionNote()(session("s1"));
  api.tenantId = 8;
  expect(await openSessionNow(ctx)).toMatchObject({ id: "s2" });
});

it("a draft is answered without asking the workspace, and anything else is refused where it may not be asked", async () => {
  const { sessionNote, openSessionNow } = await aWindow();
  api.denied = true;
  await expect(openSessionNow(ctx)).rejects.toThrow();
  sessionNote()(session("d1", { durable: false, tenantId: undefined }));
  expect(await openSessionNow(ctx)).toMatchObject({ id: "d1", durable: false });
  expect(api.list).not.toHaveBeenCalled();
});

it("regression: a deleted session is not the open one any more", async () => {
  const { sessionNote, forgetOpenSession, onOpenSession, openSessionNow } = await aWindow();
  const heard = vi.fn();
  sessionNote()(session("s1"));
  onOpenSession(heard);
  forgetOpenSession("another");
  expect(heard).not.toHaveBeenCalled();
  forgetOpenSession("s1");
  expect(heard).toHaveBeenCalledOnce();
  api.list.mockResolvedValue([{ id: "s2", title: "Mine", status: "active" }]);
  expect(await openSessionNow(ctx)).toMatchObject({ id: "s2" });
});

it("tells who listens when the window goes to another session, and not when it stays", async () => {
  const { sessionNote, onOpenSession } = await aWindow();
  const heard = vi.fn(), note = sessionNote();
  const listening = onOpenSession(heard);
  note(session("s1"));
  note(session("s1"));
  expect(heard).toHaveBeenCalledOnce();
  listening.dispose();
  note(session("s2"));
  expect(heard).toHaveBeenCalledOnce();
});
