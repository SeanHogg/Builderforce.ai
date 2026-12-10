import { describe, expect, it, vi } from "vitest";
import { createManifestFollower } from "./manifestFollower.js";

const manifest = (usdPerDay: number) =>
  ({ name: "org", agents: { a: { role: "writer" } }, capabilities: { workforce: { budget: { usdPerDay } } } }) as unknown;

describe("createManifestFollower", () => {
  it("regression: a manifest delivered before the workforce is attached is applied once it is, newest only", () => {
    const setBudget = vi.fn();
    const follower = createManifestFollower(() => undefined);
    follower.deliver(manifest(3));
    follower.deliver(manifest(7));
    expect(setBudget).not.toHaveBeenCalled();
    follower.attach({ setBudget }, {});
    expect(setBudget).toHaveBeenCalledTimes(1);
    expect(setBudget.mock.calls[0]![0]).toMatchObject({ usdPerDay: 7 });
  });

  it("applies a manifest delivered after attach, and nothing when it is the budget the workforce was built with", () => {
    const setBudget = vi.fn();
    const follower = createManifestFollower(() => undefined);
    follower.attach({ setBudget }, { usdPerDay: 5 });
    follower.deliver(manifest(5));
    expect(setBudget).not.toHaveBeenCalled();
    follower.deliver(manifest(6));
    expect(setBudget).toHaveBeenCalledTimes(1);
  });

  it("regression: two quick saves whose reads resolve out of order leave the LATEST save applied", () => {
    const setBudget = vi.fn();
    const follower = createManifestFollower(() => undefined);
    follower.attach({ setBudget }, {});
    const first = follower.read();
    const second = follower.read();
    // The second (newer) save's read finishes first; the first one's, finishing late, is stale.
    second(manifest(9));
    first(manifest(2));
    expect(setBudget).toHaveBeenCalledTimes(1);
    expect(setBudget.mock.calls[0]![0]).toMatchObject({ usdPerDay: 9 });
  });

  it("regression: a newer read that FAILS (never delivers) does not supersede an older read still in flight", () => {
    const setBudget = vi.fn();
    const follower = createManifestFollower(() => undefined);
    follower.attach({ setBudget }, {});
    const older = follower.read();
    follower.read(); // the newer save could not be parsed: nothing is ever delivered for it
    older(manifest(8));
    expect(setBudget).toHaveBeenCalledTimes(1);
    expect(setBudget.mock.calls[0]![0]).toMatchObject({ usdPerDay: 8 });
  });

  it("a stale read that finishes before attach is dropped too", () => {
    const setBudget = vi.fn();
    const follower = createManifestFollower(() => undefined);
    const first = follower.read();
    const second = follower.read();
    first(manifest(1));
    second(manifest(4));
    follower.attach({ setBudget }, {});
    expect(setBudget).toHaveBeenCalledTimes(1);
    expect(setBudget.mock.calls[0]![0]).toMatchObject({ usdPerDay: 4 });
  });

  it("reports a failing apply through onError", () => {
    const onError = vi.fn();
    const follower = createManifestFollower(onError);
    follower.attach({ setBudget: () => { throw new Error("boom"); } }, {});
    follower.deliver(manifest(2));
    expect(onError).toHaveBeenCalledTimes(1);
  });
});
