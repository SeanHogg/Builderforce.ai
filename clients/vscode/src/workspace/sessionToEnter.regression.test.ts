import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ key: undefined as string | undefined, pick: undefined as string | undefined, own: "", ask: vi.fn(), command: vi.fn() }));
vi.mock("vscode", () => ({
  l10n: { t: (text: string) => text }, window: { showInformationMessage: h.ask }, commands: { executeCommand: h.command },
}));
vi.mock("../gateway/gateway", () => ({ SECRET_KEY: "key" }));
vi.mock("./workspaceSession", () => ({
  enterSession: async (_ctx: unknown, id: string, signedIn: boolean) => ({ id, durable: signedIn }), isFolderDraft: (_ctx: unknown, id: string) => id === h.own,
}));

import { sessionToEnter } from "./sessionToEnter";

const ctx = { secrets: { get: async () => h.key } } as never;

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(h, { key: undefined, pick: undefined, own: "" });
  h.ask.mockImplementation(async () => h.pick);
});

it("regression: signed in, a session opens at once", async () => {
  h.key = "k";
  expect(await sessionToEnter(ctx, "s1")).toEqual({ id: "s1", durable: true });
  expect(h.ask).not.toHaveBeenCalled();
});

it("regression: signed out, a draft of this device and the folder's own open at once", async () => {
  expect(await sessionToEnter(ctx, "d1", true)).toEqual({ id: "d1", durable: false });
  h.own = "d2";
  expect(await sessionToEnter(ctx, "d2")).toEqual({ id: "d2", durable: false });
  expect(h.ask).not.toHaveBeenCalled();
});

it("regression: signed out, a session of the workspace asks the person to sign in, and opens once they have", async () => {
  h.pick = "Sign in";
  h.command.mockImplementation(async () => { h.key = "k"; });
  expect(await sessionToEnter(ctx, "s1")).toEqual({ id: "s1", durable: true });
  expect(h.command).toHaveBeenCalledExactlyOnceWith("builderforce.signIn");
});

it("regression: a person who does not sign in stays where they are", async () => {
  expect(await sessionToEnter(ctx, "s1")).toBeUndefined();
  expect(h.command).not.toHaveBeenCalled();
  h.pick = "Sign in";
  h.command.mockImplementation(async () => undefined);
  expect(await sessionToEnter(ctx, "s1")).toBeUndefined();
});
