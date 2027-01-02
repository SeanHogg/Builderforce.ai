import { expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ forget: vi.fn(), giveUp: vi.fn(async () => undefined) }));
vi.mock("./openSession", () => ({ forgetOpenSession: h.forget }));
vi.mock("./workspaceSession", () => ({ giveUpDraft: h.giveUp, forgetBoundDraft: vi.fn(async () => undefined) }));

import { sessionGone } from "./sessionGone";

it("regression: nothing in the window goes back to a deleted session, a draft of this folder included", async () => {
  const ctx = {} as never;
  await sessionGone(ctx, "d1");
  expect(h.forget).toHaveBeenCalledExactlyOnceWith("d1");
  expect(h.giveUp).toHaveBeenCalledExactlyOnceWith(ctx, "d1");
});
