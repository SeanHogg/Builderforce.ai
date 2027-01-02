import { beforeEach, expect, it, vi } from "vitest";

/* regression: signed out, a panel stayed on a saved session it could not read; signed in, it never left its draft. */

const api = vi.hoisted(() => ({
  signedIn: true, userId: "u1" as string | null, tenantId: 7 as number | undefined, parked: undefined as object | undefined,
  list: vi.fn(), create: vi.fn(),
}));
vi.mock("vscode", () => ({ window: { showWarningMessage: vi.fn() }, l10n: { t: (text: string) => text } }));
vi.mock("../bfApi", () => ({
  getTenantJwt: async () => (api.signedIn ? "token" : undefined), listCreationSessions: api.list, createCreationSession: api.create,
  getCurrentUserId: async () => (api.signedIn ? api.userId : null), workspaceTenantId: () => api.tenantId, workspacePark: () => api.parked,
}));
vi.mock("../tools/capabilityContext", () => ({ currentCapabilityInputs: () => ({}) }));
vi.mock("../tools/capabilityStates", () => ({ networkDenied: () => false }));
vi.mock("../diagnostics/errorReporter", () => ({ reportExtensionError: vi.fn(async () => undefined) }));

import { sessionGone } from "./sessionGone";
import { draftBound, enterSession, lastSavedSession, newDraftSession, savedDraft, sessionInForce, workspaceCanvasSession, type WorkspaceCanvasSession } from "./workspaceSession";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const SAVED: WorkspaceCanvasSession = { id: "s1", title: "Mine", durable: true, tenantId: 7 };

function folder() {
  const state = new Map<string, unknown>();
  return { secrets: {}, workspaceState: { get: (key: string) => state.get(key), update: async (key: string, value: unknown) => { state.set(key, value); } } } as never;
}
/** A folder with the draft its signed-out person is on, who then signs in. */
async function folderWithDraft() {
  const ctx = folder();
  api.signedIn = false;
  const draft = await workspaceCanvasSession(ctx);
  api.signedIn = true;
  return { ctx, draft };
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(api, { signedIn: true, userId: "u1", tenantId: 7, parked: undefined });
  api.list.mockReset().mockResolvedValue([{ id: "latest", title: "Latest", status: "active" }]);
});

it("regression: a session entered from the World signed out is this device's draft, and the folder's own from then on", async () => {
  api.signedIn = false;
  const ctx = folder();
  const first = await workspaceCanvasSession(ctx);
  const entered = await enterSession(ctx, "another-draft", false);
  expect(entered).toMatchObject({ id: "another-draft", durable: false });
  expect(await sessionInForce(ctx, entered, false)).toBe(entered);
  expect((await sessionInForce(ctx, first, false)).id).toBe("another-draft");
});

it("regression: a session entered from the World signed in is the workspace's, and the one this folder comes back to", async () => {
  const ctx = folder();
  expect(await enterSession(ctx, "s9", true)).toMatchObject({ id: "s9", durable: true, tenantId: 7 });
  api.list.mockResolvedValue([{ id: "latest", title: "Latest", status: "active" }, { id: "s9", title: "Nine", status: "active" }]);
  expect(await lastSavedSession(ctx)).toMatchObject({ id: "s9" });
});

it("regression: signed out, every panel of a folder is on one draft, whose id a workspace can take", async () => {
  api.signedIn = false;
  const ctx = folder();
  const draft = await sessionInForce(ctx, SAVED, false);
  expect(draft).toMatchObject({ durable: false, id: expect.stringMatching(UUID) });
  expect((await workspaceCanvasSession(ctx)).id).toBe(draft.id);
  expect(await sessionInForce(ctx, draft, true)).toBe(draft);
});

it("regression: a saved session gives way to one of the workspace the person works in now, unless that one cannot be worked in", async () => {
  const ctx = folder();
  expect(await sessionInForce(ctx, SAVED, true)).toBe(SAVED);
  api.tenantId = 8;
  api.parked = { reason: "forbidden" };
  expect(await sessionInForce(ctx, SAVED, true)).toBe(SAVED);
  api.parked = undefined;
  expect(await sessionInForce(ctx, SAVED, true)).toEqual({ id: "latest", title: "Latest", durable: true, tenantId: 8 });
});

it("regression: a session opened before the workspace was known is left after a switch too", async () => {
  const ctx = folder();
  api.tenantId = undefined;
  const early = await workspaceCanvasSession(ctx, "s1");
  expect(early.tenantId).toBeUndefined();
  expect(await sessionInForce(ctx, early, true)).toBe(early);
  api.tenantId = 7;
  const known = await sessionInForce(ctx, early, true);
  expect(known).toEqual({ ...early, tenantId: 7 });
  api.tenantId = 8;
  expect(await sessionInForce(ctx, known, true)).toMatchObject({ id: "latest", tenantId: 8 });
});

it("regression: a draft the workspace saved is the saved session from then on, and the next draft is a new one", async () => {
  const { ctx, draft } = await folderWithDraft();
  expect(await savedDraft(ctx, draft, draft.id)).toEqual({ id: draft.id, title: draft.title, durable: true, tenantId: 7 });
  api.list.mockResolvedValue([{ id: "latest", title: "Latest", status: "active" }, { id: draft.id, title: "Draft", status: "active" }]);
  expect(await lastSavedSession(ctx)).toMatchObject({ id: draft.id, durable: true });
  api.signedIn = false;
  expect((await workspaceCanvasSession(ctx)).id).not.toBe(draft.id);
});

it("regression: a draft a workspace took and has not saved is not the next signed-out person's", async () => {
  const { ctx, draft } = await folderWithDraft();
  await draftBound(ctx, draft.id);
  expect(await sessionInForce(ctx, draft, true)).toBe(draft);
  api.signedIn = false;
  const next = await sessionInForce(ctx, draft, false);
  expect(next).toMatchObject({ durable: false, id: expect.stringMatching(UUID) });
  expect(next.id).not.toBe(draft.id);
  expect((await workspaceCanvasSession(ctx)).id).toBe(next.id);
});

it("regression: with no session in reach, a draft the workspace took is gone on with by its own person in that workspace only", async () => {
  const { ctx, draft } = await folderWithDraft();
  await draftBound(ctx, draft.id);
  api.list.mockRejectedValue(new Error("offline"));
  expect((await workspaceCanvasSession(ctx)).id).toBe(draft.id);
  api.userId = "u2";
  expect((await workspaceCanvasSession(ctx)).id).not.toBe(draft.id);
  Object.assign(api, { userId: "u1", tenantId: 8 });
  expect((await workspaceCanvasSession(ctx)).id).not.toBe(draft.id);
});

it("regression: in another workspace a new draft is started, one for all panels, and back in the first the draft it took is gone on with", async () => {
  const { ctx, draft } = await folderWithDraft();
  await draftBound(ctx, draft.id);
  api.tenantId = 8;
  const fresh = await newDraftSession(ctx, draft.id);
  expect(fresh).toMatchObject({ durable: false });
  expect(fresh.id).not.toBe(draft.id);
  expect((await newDraftSession(ctx, draft.id)).id).toBe(fresh.id);
  api.tenantId = 7;
  expect((await newDraftSession(ctx, fresh.id)).id).toBe(draft.id);
});

it("regression: a deleted draft that a workspace took is not gone on with, and another one still is", async () => {
  const { ctx, draft } = await folderWithDraft();
  await draftBound(ctx, draft.id);
  api.list.mockRejectedValue(new Error("offline"));
  await sessionGone(ctx, "another");
  expect((await workspaceCanvasSession(ctx)).id).toBe(draft.id);
  await sessionGone(ctx, draft.id);
  expect((await workspaceCanvasSession(ctx)).id).not.toBe(draft.id);
});

it("regression: a saved session nobody named is opened under the editor's own default, not under the text the API keeps for it", async () => {
  api.list.mockResolvedValue([{ id: "s1", title: "Untitled board", status: "active" }]);
  expect(await lastSavedSession(folder())).toMatchObject({ id: "s1", title: "Untitled Session" });
});

it("regression: asking for the last saved session makes none, and passes over the archived ones", async () => {
  const ctx = folder();
  api.list.mockResolvedValue([{ id: "old", title: "Old", status: "archived" }]);
  expect(await lastSavedSession(ctx)).toBeUndefined();
  expect(api.create).not.toHaveBeenCalled();
});
