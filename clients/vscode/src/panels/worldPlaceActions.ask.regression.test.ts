import { beforeEach, expect, it, vi } from "vitest";

/* regression: what a person asked in the World ran where its answer, its approval and its limits were not shown. */

const h = vi.hoisted(() => ({ openWorkspace: vi.fn(async (..._args: unknown[]) => undefined), surfaceError: vi.fn() }));
vi.mock("vscode", () => ({ l10n: { t: (text: string) => text }, commands: { executeCommand: vi.fn() } }));
vi.mock("../workspace/openWorkspace", () => ({ openWorkspace: h.openWorkspace }));
vi.mock("../diagnostics/errorReporter", () => ({ surfaceError: h.surfaceError }));
vi.mock("./projectPageLabels", () => ({ worldPlaceLabels: () => ({}) }));

import { PROJECT_HOST_MESSAGES } from "./bridgeProtocol";
import { askWorldChat } from "./worldPlaceActions";

const ctx = {} as never;
beforeEach(() => vi.clearAllMocks());

it("regression: it is sent in a chat on the session it was asked in, or left there as a draft", async () => {
  expect(PROJECT_HOST_MESSAGES).toContain("agentWorld.ask");
  await askWorldChat(ctx, { text: "Fix it", send: true, sessionId: "s1" });
  expect(h.openWorkspace).toHaveBeenLastCalledWith(ctx, { kind: "seed", text: "Fix it", send: true }, { sessionId: "s1" });
  await askWorldChat(ctx, { text: "Use this", send: false });
  expect(h.openWorkspace).toHaveBeenLastCalledWith(ctx, { kind: "seed", text: "Use this" }, undefined);
  expect(h.surfaceError).not.toHaveBeenCalled();
});

it("regression: the agent a draft names goes with it to the chat; one not named in full does not", async () => {
  const agent = { ref: "seat:finance", kind: "builtin" };
  await askWorldChat(ctx, { text: "@CFO ", send: false, agent });
  expect(h.openWorkspace).toHaveBeenLastCalledWith(ctx, { kind: "seed", text: "@CFO ", agent }, undefined);
  await askWorldChat(ctx, { text: "@CFO ", send: false, agent: { ref: 7 } });
  expect(h.openWorkspace).toHaveBeenLastCalledWith(ctx, { kind: "seed", text: "@CFO " }, undefined);
});

it("regression: a chat that does not open is said", async () => {
  const failure = new Error("no panel");
  h.openWorkspace.mockRejectedValueOnce(failure);
  await askWorldChat(ctx, { text: "Fix it", send: true });
  expect(h.surfaceError).toHaveBeenCalledWith(failure, "webview:agentWorld", expect.any(String));
});
