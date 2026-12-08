import { afterEach, describe, expect, it, vi } from "vitest";

const hostLog = vi.fn();
vi.mock("../host/hostLog", () => ({ hostLog: (...a: unknown[]) => hostLog(...a) }));
vi.mock("@seanhogg/builderforce-brain-embedded", () => ({ DEFAULT_FAILOVER_SETTINGS: { autoSelectOnFailover: false, failoverModels: [] } }));

import { FAILOVER_READ_BUDGET_MS, readFailoverBounded } from "./boundedFailoverRead";

const ON = { autoSelectOnFailover: true, failoverModels: ["or/a"] };
const DEFAULT = { autoSelectOnFailover: false, failoverModels: [] };

afterEach(() => {
  vi.useRealTimers();
  hostLog.mockReset();
});

describe("readFailoverBounded", () => {
  it("returns the read value when it arrives in time", async () => {
    expect(await readFailoverBounded(async () => ON, undefined)).toEqual(ON);
    expect(hostLog).not.toHaveBeenCalled();
  });

  it("no port: the default", async () => {
    expect(await readFailoverBounded(undefined, undefined)).toEqual(DEFAULT);
  });

  it("regression: a hung read gives up after the budget and uses the LAST known value, logged", async () => {
    vi.useFakeTimers();
    const pending = readFailoverBounded(() => new Promise(() => undefined), () => ON);
    await vi.advanceTimersByTimeAsync(FAILOVER_READ_BUDGET_MS + 1);
    expect(await pending).toEqual(ON);
    expect(hostLog).toHaveBeenCalledWith(expect.stringContaining("last known"));
  });

  it("regression: a hung read with nothing cached uses the default, logged", async () => {
    vi.useFakeTimers();
    const pending = readFailoverBounded(() => new Promise(() => undefined), () => undefined);
    await vi.advanceTimersByTimeAsync(FAILOVER_READ_BUDGET_MS + 1);
    expect(await pending).toEqual(DEFAULT);
    expect(hostLog).toHaveBeenCalledWith(expect.stringContaining("default"));
  });

  it("a read that throws is reported and falls back the same way", async () => {
    expect(await readFailoverBounded(() => Promise.reject(new Error("boom")), () => ON)).toEqual(ON);
    expect(hostLog).toHaveBeenCalledWith(expect.stringContaining("boom"));
  });
});
