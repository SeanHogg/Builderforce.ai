import { beforeEach, describe, expect, it, vi } from "vitest";

const readOrDegrade = vi.fn();
vi.mock("../shared/degradedRead", () => ({ readOrDegrade: (...a: unknown[]) => readOrDegrade(...a) }));

import { bindIdentityWithin, CHAT_IDENTITY_TIMEOUT_MS } from "./runIdentity";

beforeEach(() => readOrDegrade.mockReset());

describe("bindIdentityWithin (PRD 36)", () => {
  it("the default bound is five seconds", () => {
    expect(CHAT_IDENTITY_TIMEOUT_MS).toBe(5_000);
  });

  it("no bind port means an unbound run, without reading anything", async () => {
    expect(await bindIdentityWithin(undefined, 100)).toBeUndefined();
    expect(readOrDegrade).not.toHaveBeenCalled();
  });

  it("the bind runs through the bounded degraded read with the caller's timeout", async () => {
    const bind = vi.fn();
    readOrDegrade.mockResolvedValue({ serverChatId: 5 });
    expect(await bindIdentityWithin(bind, 250)).toEqual({ serverChatId: 5 });
    expect(readOrDegrade).toHaveBeenCalledWith("chat identity bind", bind, 250, undefined, expect.stringContaining("unbound"));
  });

  it("regression: a timeout or rejected bind degrades to unbound (undefined) and never rejects", async () => {
    readOrDegrade.mockResolvedValue(undefined);
    await expect(bindIdentityWithin(() => Promise.reject(new Error("dead endpoint")), 100)).resolves.toBeUndefined();
  });
});
