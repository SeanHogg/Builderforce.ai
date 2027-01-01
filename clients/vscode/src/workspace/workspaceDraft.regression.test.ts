import { afterEach, beforeEach, expect, it, vi } from "vitest";

/* regression: two panels of a folder are on one draft, each with a store of its own; signing in could part them, or lose one's work. */

const api = vi.hoisted(() => ({ tenantId: 7, list: vi.fn(), report: vi.fn(async () => undefined) }));
vi.mock("vscode", () => ({ window: { showWarningMessage: vi.fn() }, l10n: { t: (text: string) => text } }));
vi.mock("../bfApi", () => ({
  getTenantJwt: async () => "token", listCreationSessions: api.list, createCreationSession: vi.fn(),
  getCurrentUserId: async () => "u1", workspaceTenantId: () => api.tenantId, workspacePark: () => undefined,
}));
vi.mock("../tools/capabilityContext", () => ({ currentCapabilityInputs: () => ({}) }));
vi.mock("../tools/capabilityStates", () => ({ networkDenied: () => false }));
vi.mock("../diagnostics/errorReporter", () => ({ reportExtensionError: api.report }));

import { WorkspaceDraft } from "./workspaceDraft";
import type { WorkspaceCanvasSession } from "./workspaceSession";

const LATEST = { id: "latest", title: "Latest", status: "active" };
let drafts = 0;
const open: WorkspaceDraft[] = [];

/** One folder; every panel opened in it is on its draft. */
function folder() {
  const state = new Map<string, unknown>();
  const ctx = { secrets: {}, workspaceState: { get: (key: string) => state.get(key), update: async (key: string, value: unknown) => { state.set(key, value); } } } as never;
  const draft: WorkspaceCanvasSession = { id: `draft-${drafts += 1}`, title: "Draft", durable: false };
  state.set("builderforce.localCanvasSession", draft.id);
  const panel = () => {
    const shown = { session: draft }, answers: unknown[] = [];
    const show = vi.fn((session: WorkspaceCanvasSession) => { shown.session = session; });
    const surface = new WorkspaceDraft(ctx, { session: () => shown.session, show, respond: (_id, _ok, result) => { answers.push(result); } });
    open.push(surface);
    return {
      shown, show, surface,
      say: (step: string, savedId?: string) => surface.handle({ type: "session.draft", step, savedId } as never),
      /** What the host answers a panel with nothing on its draft. */
      ask: async () => { await surface.handle({ type: "session.lastSaved", id: "r1" } as never); return answers.at(-1); },
    };
  };
  return { draft, state, panel };
}

beforeEach(() => { vi.clearAllMocks(); api.tenantId = 7; api.list.mockReset().mockResolvedValue([LATEST]); });
afterEach(() => { for (const surface of open.splice(0)) surface.dispose(); });

it("regression: one panel has something on the draft and is saved first: the empty one follows it there", async () => {
  const { draft, panel } = folder();
  const worked = panel(), empty = panel();
  await worked.say("held");
  await worked.say("bound");
  await worked.say("saved", draft.id);
  const saved = { id: draft.id, title: "Draft", durable: true, tenantId: 7 };
  expect(worked.shown.session).toEqual(saved);
  expect(empty.shown.session).toEqual(saved);
});

it("regression: the empty panel asks first: it stays on the draft, and follows once the other's work is saved", async () => {
  const { draft, panel } = folder();
  const worked = panel(), empty = panel();
  await worked.say("held");
  expect(await empty.ask()).toBeNull();
  await empty.say("bound");
  expect(empty.shown.session.id).toBe(draft.id);
  await worked.say("bound");
  await worked.say("saved", draft.id);
  expect(empty.shown.session).toEqual(worked.shown.session);
  expect(empty.shown.session).toMatchObject({ id: draft.id, durable: true });
});

it("regression: an empty panel whose answer comes in after the other was saved goes to that session, not to the last one", async () => {
  const { draft, state, panel } = folder();
  const worked = panel(), empty = panel();
  let answer = (_sessions: unknown[]): void => undefined;
  api.list.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
  await worked.say("held");
  const asked = empty.ask();
  await Promise.resolve();
  await worked.say("saved", draft.id);
  answer([LATEST]);
  expect(await asked).not.toEqual({ id: "latest" });
  expect(empty.shown.session).toMatchObject({ id: draft.id, durable: true });
  expect(state.get("builderforce.workspaceCanvasSession")).toBe(draft.id);
});

it("regression: both have something on the draft: whichever is saved first, both are on that one session", async () => {
  const { draft, state, panel } = folder();
  const first = panel(), second = panel();
  for (const each of [first, second]) { await each.say("held"); await each.say("bound"); }
  await second.say("saved", draft.id);
  expect(first.shown.session).toEqual(second.shown.session);
  expect(first.shown.session).toMatchObject({ id: draft.id, durable: true });
  // Said again by the other one, it is about a draft that is no longer on screen.
  await first.say("saved", draft.id);
  expect(first.show).toHaveBeenCalledTimes(1);
  expect(state.get("builderforce.localCanvasSession")).toBeUndefined();
});

it("regression: with nothing on any of them the panel goes to the last saved session, and only to the one it was told", async () => {
  const { draft, panel } = folder();
  const one = panel(), two = panel();
  expect(await one.ask()).toEqual({ id: "latest" });
  await one.say("left", "another");
  expect(one.shown.session).toBe(draft);
  await one.say("left", "latest");
  expect(one.shown.session).toMatchObject({ id: "latest", durable: true });
  expect(two.shown.session).toBe(draft);
  expect(await two.ask()).toEqual({ id: "latest" });
});

it("regression: something put on the draft before the panel goes keeps it there", async () => {
  const { draft, state, panel } = folder();
  const one = panel();
  await one.ask();
  await one.say("held");
  await one.say("left", "latest");
  expect(one.show).not.toHaveBeenCalled();
  expect(one.shown.session).toBe(draft);
  expect(state.get("builderforce.localCanvasSession")).toBe(draft.id);
});

it.each([["while it goes", false], ["once the other session is there", true]])("regression: something put on the draft %s brings the panel back to it", async (_when, gone) => {
  const { draft, state, panel } = folder();
  const one = panel();
  await one.ask();
  const leaving = one.say("left", "latest");
  if (gone) await leaving;
  await one.say("held");
  await leaving;
  expect(one.shown.session).toBe(draft);
  expect(state.get("builderforce.localCanvasSession")).toBe(draft.id);
  // It is on the draft as before: what the workspace saves is what it shows.
  await one.say("bound");
  await one.say("saved", draft.id);
  expect(one.shown.session).toMatchObject({ id: draft.id, durable: true });
});

it("regression: a panel whose person has gone on to another session is not taken back to the draft", async () => {
  const { panel } = folder();
  const one = panel();
  await one.ask();
  await one.say("left", "latest");
  const opened: WorkspaceCanvasSession = { id: "opened", title: "Opened", durable: true, tenantId: 7 };
  one.shown.session = opened;
  await one.say("held");
  expect(one.shown.session).toBe(opened);
});

it("regression: a closed panel holds nobody, and with no session in reach the draft stays and why is reported", async () => {
  const { draft, panel } = folder();
  const closed = panel(), empty = panel();
  await closed.say("held");
  closed.surface.dispose();
  expect(await empty.ask()).toEqual({ id: "latest" });
  const failure = new Error("offline");
  api.list.mockRejectedValue(failure);
  expect(await empty.ask()).toBeNull();
  expect(api.report).toHaveBeenCalledWith(failure, expect.objectContaining({ operation: "workspace:lastSavedSession" }));
  expect(empty.shown.session).toBe(draft);
});

it("regression: in a workspace that did not take it, the draft gives way to a new one", async () => {
  const { draft, panel } = folder();
  const shown = panel();
  await shown.say("held");
  await shown.say("bound");
  api.tenantId = 8;
  await shown.say("new");
  expect(shown.shown.session.durable).toBe(false);
  expect(shown.shown.session.id).not.toBe(draft.id);
});
