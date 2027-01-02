/** An address followed from the canvas in an editor tab. */
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ openExternal: vi.fn(async () => true), failed: vi.fn() }));
vi.mock("vscode", () => ({
  l10n: { t: (text: string) => text }, env: { openExternal: h.openExternal }, commands: { executeCommand: vi.fn() }, Uri: { parse: (value: string) => value },
}));
vi.mock("../gateway/gateway", () => ({ getWebBaseUrl: () => "https://web.test" }));
vi.mock("../diagnostics/errorReporter", () => ({ surfaceError: h.failed }));

import { handleOpenMessage } from "./workspaceOpenHandlers";

const hooks = { openBoard: vi.fn(async () => undefined), openSessions: vi.fn(async () => undefined) };
const follow = (path: string, more: object = {}) => handleOpenMessage({ type: "canvas.navigate", path, ...more } as never, { hooks } as never);

beforeEach(() => vi.clearAllMocks());

it("regression: a session opens with what its address asks for", async () => {
  await follow("/create/s1?focus=mail&share=1");
  expect(hooks.openBoard).toHaveBeenCalledExactlyOnceWith("s1", false, { query: "focus=mail&share=1" });
});

it("regression: a session gone to for its chat opens with its conversation", async () => {
  await follow("/create/s2", { chat: true, onDevice: true });
  expect(hooks.openBoard).toHaveBeenCalledExactlyOnceWith("s2", true, { query: "", chat: true });
});

it("regression: all the sessions are in the World, not in the browser", async () => {
  await follow("/create");
  expect(hooks.openSessions).toHaveBeenCalledOnce();
  expect(h.openExternal).not.toHaveBeenCalled();
  const failure = new Error("no panel");
  hooks.openSessions.mockRejectedValueOnce(failure);
  await follow("/create");
  await vi.waitFor(() => expect(h.failed).toHaveBeenCalledWith(failure, "workspace:openSessions", expect.any(String)));
});
