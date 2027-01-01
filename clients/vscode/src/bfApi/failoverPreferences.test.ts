import { beforeEach, describe, expect, it, vi } from "vitest";

const authed = vi.fn();
const logLine = vi.fn();
vi.mock("./transport", () => ({ authed: (...a: unknown[]) => authed(...a) }));
vi.mock("../diagnostics/errorReporter", () => ({ logLine: (...a: unknown[]) => logLine(...a) }));

import {
  applyFailoverPatch,
  bindByoOrders,
  failoverPatchOf,
  fetchFailoverSettings,
  invalidateFailoverCache,
  lastKnownFailoverSettings,
  readFailoverSettings,
  resetFailoverCache,
  writeFailoverSettings,
  FAILOVER_CACHE_TTL_MS,
} from "./failoverPreferences";

import { setSessionIdentityProvider } from "./sessionIdentity";

const secrets = {} as never;

beforeEach(() => {
  setSessionIdentityProvider(() => "");
  authed.mockReset();
  logLine.mockReset();
  // The read is cached module-wide now: every test starts cold.
  resetFailoverCache();
  vi.useRealTimers();
});

describe("failover read cache and the throwing fetch", () => {
  it("regression: fetchFailoverSettings THROWS when unreadable (the webview read-error path), unlike the defaulting run read", async () => {
    authed.mockRejectedValue(new Error("offline"));
    await expect(fetchFailoverSettings(secrets)).rejects.toThrow("offline");
    expect(await readFailoverSettings(secrets)).toEqual({ autoSelectOnFailover: false, failoverModels: [] });
  });

  it("regression: a second run inside the TTL does not hit the network", async () => {
    authed.mockResolvedValue({ preferences: { autoSelectOnFailover: true, failoverModels: [] } });
    await readFailoverSettings(secrets);
    await readFailoverSettings(secrets);
    expect(authed).toHaveBeenCalledTimes(1);
  });

  it("re-reads once the TTL has passed", async () => {
    vi.useFakeTimers();
    authed.mockResolvedValue({ preferences: {} });
    await readFailoverSettings(secrets);
    vi.advanceTimersByTime(FAILOVER_CACHE_TTL_MS + 1);
    await readFailoverSettings(secrets);
    expect(authed).toHaveBeenCalledTimes(2);
  });

  it("regression: a save invalidates the cache, so the next run reads the new value", async () => {
    authed.mockResolvedValueOnce({ preferences: { autoSelectOnFailover: false } });
    await readFailoverSettings(secrets);
    authed.mockResolvedValueOnce(undefined);
    await writeFailoverSettings(secrets, { autoSelectOnFailover: true });
    authed.mockResolvedValueOnce({ preferences: { autoSelectOnFailover: true } });
    expect((await readFailoverSettings(secrets)).autoSelectOnFailover).toBe(true);
    expect(authed).toHaveBeenCalledTimes(3);
  });

  it("keeps the last value for a bounded wait that timed out, and applies a written patch over it", async () => {
    expect(lastKnownFailoverSettings()).toBeUndefined();
    authed.mockResolvedValue({ preferences: { autoSelectOnFailover: false, failoverModels: ["or/a"] } });
    await fetchFailoverSettings(secrets);
    expect(applyFailoverPatch({ autoSelectOnFailover: true })).toEqual({ autoSelectOnFailover: true, failoverModels: ["or/a"] });
    expect(lastKnownFailoverSettings()?.autoSelectOnFailover).toBe(true);
  });
});

describe("readFailoverSettings", () => {
  it("parses the saved preference", async () => {
    authed.mockResolvedValue({ preferences: { autoSelectOnFailover: true, failoverModels: ["or/a"] } });
    expect(await readFailoverSettings(secrets)).toEqual({ autoSelectOnFailover: true, failoverModels: ["or/a"] });
  });

  it("regression: an unreadable preference falls to the default AND is reported (never a silent catch)", async () => {
    authed.mockRejectedValue(new Error("401 signed out"));
    expect(await readFailoverSettings(secrets)).toEqual({ autoSelectOnFailover: false, failoverModels: [] });
    expect(logLine).toHaveBeenCalledWith(expect.stringContaining("401 signed out"));
  });
});

describe("failover cache is keyed by identity", () => {
  it("regression: another workspace / person never sees the previous identity's cached value", async () => {
    setSessionIdentityProvider(() => "1:alice");
    authed.mockResolvedValueOnce({ preferences: { autoSelectOnFailover: true, failoverModels: ["or/a"] } });
    expect((await readFailoverSettings(secrets)).autoSelectOnFailover).toBe(true);

    setSessionIdentityProvider(() => "2:bob");
    expect(lastKnownFailoverSettings()).toBeUndefined();
    authed.mockResolvedValueOnce({ preferences: { autoSelectOnFailover: false } });
    expect((await readFailoverSettings(secrets)).autoSelectOnFailover).toBe(false);
    expect(authed).toHaveBeenCalledTimes(2);
  });

  it("regression: an unreadable preference falls to THIS identity's last known value, not the default and not another identity's", async () => {
    setSessionIdentityProvider(() => "1:alice");
    authed.mockResolvedValueOnce({ preferences: { autoSelectOnFailover: true, failoverModels: ["or/a"] } });
    await fetchFailoverSettings(secrets);
    invalidateFailoverCache();
    authed.mockRejectedValueOnce(new Error("offline"));
    expect(await readFailoverSettings(secrets)).toEqual({ autoSelectOnFailover: true, failoverModels: ["or/a"] });

    setSessionIdentityProvider(() => "2:bob");
    authed.mockRejectedValueOnce(new Error("offline"));
    expect(await readFailoverSettings(secrets)).toEqual({ autoSelectOnFailover: false, failoverModels: [] });
  });
});

describe("failoverPatchOf / writeFailoverSettings", () => {
  it("sends only the keys the person changed", () => {
    expect(failoverPatchOf({ type: "failover.set", autoSelectOnFailover: true })).toEqual({ autoSelectOnFailover: true });
    expect(failoverPatchOf({ type: "failover.set", failoverModels: ["a", "a", "b"] })).toEqual({ failoverModels: ["a", "b"] });
    expect(failoverPatchOf({ type: "failover.set" })).toEqual({});
  });

  it("an empty patch makes no request", async () => {
    await writeFailoverSettings(secrets, {});
    expect(authed).not.toHaveBeenCalled();
  });

  it("a save PUTs the partial patch", async () => {
    authed.mockResolvedValue(undefined);
    await writeFailoverSettings(secrets, { autoSelectOnFailover: true });
    expect(authed).toHaveBeenCalledWith(secrets, "/api/account/brain-preferences", expect.objectContaining({ method: "PUT", body: JSON.stringify({ autoSelectOnFailover: true }) }));
  });
});

it("retains an offline BYO edit through reload and retries only as its owner", async () => {
  const rows = new Map<string, unknown>();
  const workspaceState = {
    get: (key: string) => rows.get(key),
    update: async (key: string, value: unknown) => { rows.set(key, value); },
  };
  const bind = () => bindByoOrders({ workspaceState, secrets } as never, () => true, vi.fn());
  setSessionIdentityProvider(() => "1:alice");
  bind();
  authed.mockRejectedValueOnce(new TypeError("fetch failed"));
  await writeFailoverSettings(secrets, failoverPatchOf({ byoVendors: ["xai", "openai", "xai"] }));
  resetFailoverCache();
  const retry = bind();
  expect(lastKnownFailoverSettings()?.byoVendors).toEqual(["xai", "openai"]);
  setSessionIdentityProvider(() => "1:bob");
  await retry();
  expect(authed).toHaveBeenCalledTimes(1);
  setSessionIdentityProvider(() => "1:alice");
  authed.mockResolvedValueOnce({ preferences: {} });
  await retry();
  expect(authed).toHaveBeenLastCalledWith(secrets, "/api/account/brain-preferences", expect.objectContaining({
    asTenant: 1, method: "PUT", body: JSON.stringify({ byoVendors: ["xai", "openai"] }),
  }));
});
