import { beforeEach, describe, expect, it } from "vitest";
import { forgetProgressFeeds, leaseFeed } from "./l3ProgressFeed";

beforeEach(() => forgetProgressFeeds());

describe("leaseFeed", () => {
  it("publishes to every listener of a key and replays the latest to a late one", () => {
    const a: number[] = [];
    const b: number[] = [];
    const owner = leaseFeed("k", (p) => a.push(p.done));
    owner.runStarted();
    owner.publish({ done: 1, total: 4 });
    const joiner = leaseFeed("k", (p) => b.push(p.done));
    expect(joiner.joined).toBe(true);
    owner.publish({ done: 2, total: 4 });
    expect(a).toEqual([1, 2]);
    expect(b).toEqual([1, 2]);
  });

  it("a left listener hears no more, and a feed with no run and no listener is forgotten", () => {
    const heard: number[] = [];
    const lease = leaseFeed("k", (p) => heard.push(p.done));
    lease.leave();
    expect(leaseFeed("k").joined).toBe(false);
    leaseFeed("k").publish({ done: 9, total: 9 });
    expect(heard).toEqual([]);
  });

  it("a null key has nobody to share with: the listener is told directly", () => {
    const heard: number[] = [];
    leaseFeed(null, (p) => heard.push(p.done)).publish({ done: 3, total: 3 });
    expect(heard).toEqual([3]);
  });
});
