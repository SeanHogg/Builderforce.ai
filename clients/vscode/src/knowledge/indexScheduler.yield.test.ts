import { describe, expect, it, vi } from "vitest";

// The spy is reached at call time through the factory's wrapper, so it holds whatever the module graph does.
const yieldSpy = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("@builderforce/code/schedule", () => ({ yieldToEventLoop: () => yieldSpy() }));

import { realClock } from "./indexBudget";
import { IndexQueue, PRIORITY, SliceRunner } from "./indexScheduler";

describe("the background indexer's default yield between slices", () => {
  it("regression: without deps.yieldTurn, each slice hands the loop back through yieldToEventLoop from @builderforce/code/schedule", async () => {
    yieldSpy.mockClear();
    const q = new IndexQueue();
    q.push("a", PRIORITY.rest);
    const work = vi.fn(async (_batch: string[]) => undefined);
    await new SliceRunner(q, { clock: realClock, pausedBy: () => undefined, work }).kick();
    expect(work).toHaveBeenCalledTimes(1);
    expect(yieldSpy).toHaveBeenCalledTimes(1);
  });

  it("a host's own yieldTurn replaces the default", async () => {
    yieldSpy.mockClear();
    const q = new IndexQueue();
    q.push("a", PRIORITY.rest);
    const yieldTurn = vi.fn(async () => undefined);
    await new SliceRunner(q, { clock: realClock, pausedBy: () => undefined, work: async () => undefined, yieldTurn }).kick();
    expect(yieldTurn).toHaveBeenCalledTimes(1);
    expect(yieldSpy).not.toHaveBeenCalled();
  });
});
