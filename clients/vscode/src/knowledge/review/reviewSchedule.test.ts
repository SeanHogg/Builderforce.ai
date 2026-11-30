import { describe, expect, it, vi } from "vitest";
import {
  COMMIT_DEBOUNCE_MS, DEFAULT_KEEP, keepKey, lastHeadKey, NIGHT_LATE_MS, msUntilNextNight, REPOSITORY_WAIT_MS, ReviewSchedule, type KnowledgeKeep, type ReviewScheduleDeps, type ScheduleMemento,
} from "./reviewSchedule";

const ROOT = { rootId: "root-a", rootPath: "/work/a" };
/** A subfolder root: not a workspace folder, but a review can name it. */
const SUB = { rootId: "root-sub", rootPath: "/work/a/pkg" };

/** A schedule over fakes: timers are captured, the watcher's callback is kept, HEAD and "reviewing" are settable. */
function rig(over: Partial<ReviewScheduleDeps> = {}) {
  const store = new Map<string, unknown>();
  const memento: ScheduleMemento = { get: <T>(k: string) => store.get(k) as T | undefined, update: async (k, v) => { store.set(k, v); }, keys: () => [...store.keys()] };
  const timers: Array<{ run: () => void; ms: number; cleared: boolean }> = [];
  const state = { head: "sha-1" as string | undefined, reviewing: false, now: new Date(2026, 0, 10, 12, 0, 0).getTime() };
  const reviews: Array<{ rootId: string; force: boolean }> = [];
  const reported: Array<{ error: unknown; operation: string }> = [];
  let onCommit: (() => void) | undefined;
  const disposed = vi.fn();
  let finish: (() => void) | undefined;
  const deps: ReviewScheduleDeps = {
    memento: () => memento,
    roots: () => [ROOT],
    resolveRoot: (id) => (id === ROOT.rootId ? ROOT : id === SUB.rootId ? SUB : undefined),
    watchCommits: (_path, cb) => { onCommit = cb; return { dispose: disposed }; },
    head: async () => state.head,
    isReviewing: () => state.reviewing,
    review: (rootId, force) => { reviews.push({ rootId, force }); return new Promise<void>((resolve) => { finish = resolve; }); },
    report: (error, operation) => reported.push({ error, operation }),
    now: () => state.now,
    setTimer: (run, ms) => {
      const timer = { run: () => {
        if (timer.cleared) return;
        timer.cleared = true;
        run();
      }, ms, cleared: false };
      timers.push(timer);
      return timer;
    },
    clearTimer: (t) => { (t as { cleared: boolean }).cleared = true; },
    ...over,
  };
  const schedule = new ReviewSchedule(deps);
  const live = () => timers.filter((t) => !t.cleared);
  /** A commit lands: HEAD moves, the watcher fires, the debounce settles, HEAD is read. */
  const commit = async (sha: string) => { state.head = sha; onCommit?.(); live().at(-1)?.run(); await vi.waitFor(() => undefined); await Promise.resolve(); await Promise.resolve(); };
  return { schedule, state, reviews, reported, timers, live, commit, fire: () => onCommit?.(), disposed, finish: () => finish?.(), store };
}

describe("msUntilNextNight", () => {
  it("is the time to today's 02:00 when it is still ahead", () => {
    expect(msUntilNextNight(new Date(2026, 0, 10, 1, 0, 0).getTime())).toBe(60 * 60 * 1000);
  });
  it("is tomorrow's 02:00 once it has passed, and exactly 02:00 counts as passed", () => {
    expect(msUntilNextNight(new Date(2026, 0, 10, 12, 0, 0).getTime())).toBe(14 * 60 * 60 * 1000);
    expect(msUntilNextNight(new Date(2026, 0, 10, 2, 0, 0).getTime())).toBe(24 * 60 * 60 * 1000);
  });
});

describe("choice", () => {
  it("defaults to ask and is kept per root in the memento", async () => {
    const { schedule, store } = rig();
    expect(schedule.get("root-a")).toBe(DEFAULT_KEEP);
    await schedule.set("root-a", "night");
    expect(store.get(keepKey("root-a"))).toBe("night");
    expect(schedule.get("root-a")).toBe("night");
  });
  it("ignores a stored value that is not a choice", () => {
    const { schedule, store } = rig();
    store.set(keepKey("root-a"), "hourly");
    expect(schedule.get("root-a")).toBe("ask");
  });
});

describe("ask", () => {
  it("arms nothing and starts nothing", async () => {
    const { schedule, live, reviews } = rig();
    await schedule.set("root-a", "ask");
    schedule.refresh();
    expect(live()).toHaveLength(0);
    expect(reviews).toHaveLength(0);
  });
});

describe("night", () => {
  it("sets one timer to the next 02:00 and runs a FULL review when it fires, then re-arms", async () => {
    const { schedule, live, reviews, state, finish } = rig();
    await schedule.set("root-a", "night");
    expect(live()).toHaveLength(1);
    expect(live()[0]!.ms).toBe(14 * 60 * 60 * 1000);
    state.now = new Date(2026, 0, 11, 2, 0, 0).getTime();
    live()[0]!.run();
    await vi.waitFor(() => expect(reviews).toEqual([{ rootId: "root-a", force: true }]));
    // The fired timer was replaced by the next night's.
    expect(live().at(-1)!.ms).toBe(24 * 60 * 60 * 1000);
    finish();
  });

  it("does not start while a review of the root is running (its own, or another's)", async () => {
    const { schedule, live, reviews, state, finish } = rig();
    await schedule.set("root-a", "night");
    state.reviewing = true;
    live()[0]!.run();
    await new Promise((r) => setTimeout(r, 0));
    expect(reviews).toHaveLength(0);
    state.reviewing = false;
    live().at(-1)!.run();
    await vi.waitFor(() => expect(reviews).toHaveLength(1));
    live().at(-1)!.run(); // still in flight: the next night's timer firing early starts nothing
    await new Promise((r) => setTimeout(r, 0));
    expect(reviews).toHaveLength(1);
    finish();
  });
});

describe("commit", () => {
  it("starts a changed-files-only review after HEAD moves, once the burst settles", async () => {
    const { schedule, commit, reviews, live } = rig();
    await schedule.set("root-a", "commit");
    await Promise.resolve();
    expect(live()).toHaveLength(0);
    await commit("sha-2");
    expect(reviews).toEqual([{ rootId: "root-a", force: false }]);
  });

  it("debounces: the watcher firing again restarts the wait, so a burst is one look", async () => {
    const { schedule, live, fire, timers } = rig();
    await schedule.set("root-a", "commit");
    fire();
    fire();
    fire();
    expect(timers).toHaveLength(3);
    expect(live()).toHaveLength(1);
    expect(live()[0]!.ms).toBe(COMMIT_DEBOUNCE_MS);
  });

  it("ignores a watcher event that did not move HEAD, and a HEAD git cannot read", async () => {
    const { schedule, commit, reviews, state } = rig();
    await schedule.set("root-a", "commit");
    await Promise.resolve();
    await commit("sha-1");
    expect(reviews).toHaveLength(0);
    state.head = undefined;
    await commit(undefined as unknown as string);
    expect(reviews).toHaveLength(0);
  });

  it("does not start while a review is running", async () => {
    const { schedule, commit, reviews, state } = rig();
    await schedule.set("root-a", "commit");
    await Promise.resolve();
    state.reviewing = true;
    await commit("sha-2");
    expect(reviews).toHaveLength(0);
  });

});

describe("errors and disposal", () => {
  it("reports a review that rejects, and frees the root for the next one", async () => {
    const boom = new Error("boom");
    const review = vi.fn(() => Promise.reject(boom));
    const { schedule, live, reported } = rig({ review });
    await schedule.set("root-a", "night");
    live()[0]!.run();
    await vi.waitFor(() => expect(reported).toHaveLength(1));
    expect(reported[0]).toEqual({ error: boom, operation: "scheduled review" });
    live().at(-1)!.run();
    await vi.waitFor(() => expect(reported).toHaveLength(2));
    expect(review).toHaveBeenCalledTimes(2);
  });

  it("reports a HEAD it could not read instead of swallowing it", async () => {
    const boom = new Error("git");
    const { schedule, reported } = rig({ head: () => Promise.reject(boom) });
    await schedule.set("root-a", "commit");
    await vi.waitFor(() => expect(reported.length).toBeGreaterThan(0));
    expect(reported[0]!.error).toBe(boom);
  });

  it("dispose stops every timer and watcher, and nothing starts after it", async () => {
    const { schedule, live, disposed, reviews } = rig();
    await schedule.set("root-a", "night");
    const timer = live()[0]!;
    schedule.dispose();
    expect(live()).toHaveLength(0);
    timer.run();
    await new Promise((r) => setTimeout(r, 0));
    expect(reviews).toHaveLength(0);
    await schedule.set("root-a", "commit");
    expect(live()).toHaveLength(0);
    expect(disposed).not.toHaveBeenCalled();
  });

  it("changing the choice disarms the old one: leaving commit disposes its watcher", async () => {
    const { schedule, disposed } = rig();
    await schedule.set("root-a", "commit");
    await schedule.set("root-a", "ask" as KnowledgeKeep);
    expect(disposed).toHaveBeenCalledTimes(1);
  });
});

describe("roots that are not workspace folders", () => {
  it("arms a subfolder root when its choice is saved, and again from the stored choice at refresh", async () => {
    const { schedule, live, store } = rig();
    await schedule.set("root-sub", "night");
    expect(live()).toHaveLength(1);
    schedule.dispose();
    const again = rig();
    again.store.set(keepKey("root-sub"), "night");
    again.schedule.refresh();
    expect(again.live()).toHaveLength(1);
    expect(store.get(keepKey("root-sub"))).toBe("night");
  });
});

describe("no repository", () => {
  it("is reported on the status of a commit choice when the watch found no repository", async () => {
    const { schedule } = rig({ watchCommits: () => ({ dispose: () => undefined, repository: Promise.resolve(false) }) });
    await schedule.set("root-a", "commit");
    // (the status also says what is armed and why not, AE-G075: `toMatchObject` keeps the original assertion on the fields it had)
    await vi.waitFor(() => expect(schedule.status("root-a")).toMatchObject({ keep: "commit", noRepository: true }));
  });
  it("is not reported when a repository was found", async () => {
    const { schedule } = rig({ watchCommits: () => ({ dispose: () => undefined, repository: Promise.resolve(true) }) });
    await schedule.set("root-a", "commit");
    await Promise.resolve();
    expect(schedule.status("root-a")).toMatchObject({ keep: "commit" });
    expect(schedule.status("root-a").noRepository).toBeUndefined();
  });
});

describe("workspace trust", () => {
  it("arms nothing while untrusted, and every saved choice once trust is granted", async () => {
    let trusted = false;
    const { schedule, live, store } = rig({ trusted: () => trusted });
    await schedule.set("root-a", "night");
    expect(live()).toHaveLength(0);
    expect(store.get(keepKey("root-a"))).toBe("night");
    trusted = true;
    schedule.refresh();
    expect(live()).toHaveLength(1);
  });
});

describe("the nightly review is not a blind forced run", () => {
  const nightFire = async (r: ReturnType<typeof rig>) => {
    await r.schedule.set("root-a", "night");
    r.state.now = new Date(2026, 0, 11, 2, 0, 0).getTime();
    r.live()[0]!.run();
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  it("skips when HEAD is where the last scheduled review ran and nothing is uncommitted", async () => {
    const r = rig({ hasPending: async () => false });
    r.store.set(lastHeadKey("root-a"), "sha-1");
    await nightFire(r);
    expect(r.reviews).toHaveLength(0);
  });
  it("runs when the working tree has uncommitted changes, or HEAD moved", async () => {
    const pending = rig({ hasPending: async () => true });
    pending.store.set(lastHeadKey("root-a"), "sha-1");
    await nightFire(pending);
    expect(pending.reviews).toHaveLength(1);
    const moved = rig({ hasPending: async () => false });
    moved.store.set(lastHeadKey("root-a"), "sha-0");
    await nightFire(moved);
    expect(moved.reviews).toHaveLength(1);
  });
  it("remembers the HEAD a scheduled review ran at", async () => {
    const r = rig();
    await nightFire(r);
    r.finish();
    await vi.waitFor(() => expect(r.store.get(lastHeadKey("root-a"))).toBe("sha-1"));
  });
  it("skips tonight when it wakes more than an hour after 02:00, and still re-arms for the next night", async () => {
    const r = rig();
    await r.schedule.set("root-a", "night");
    r.state.now = new Date(2026, 0, 11, 2, 0, 0).getTime() + NIGHT_LATE_MS + 1;
    r.live()[0]!.run();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(r.reviews).toHaveLength(0);
    expect(r.timers).toHaveLength(2);
  });
});

describe("diagnostics (Copy diagnostics' schedule line)", () => {
  // regression: "the radios don't work" could not be told from a memento that refused or an untrusted workspace; the schedule now says.
  it("regression: set records lastSet, and what the memento stored", async () => {
    const r = rig();
    await r.schedule.set("root-a", "commit");
    const d = r.schedule.diagnostics("root-a");
    expect(d).toMatchObject({ keep: "commit", stored: "commit", memento: true, trusted: true, armed: "commit", noRepository: false });
    expect(d.lastSet).toEqual({ keep: "commit", at: r.state.now });
    expect(d.lastTrigger).toBeUndefined();
  });

  it("regression: a memento that refuses the save is recorded in lastSet and still rejects", async () => {
    const r = rig({ memento: () => ({ get: () => undefined, update: async () => { throw new Error("quota"); } }) });
    await expect(r.schedule.set("root-a", "night")).rejects.toThrow("quota");
    expect(r.schedule.diagnostics("root-a")).toMatchObject({ keep: "night", stored: "none", lastSet: { keep: "night", error: "quota" } });
  });

  it("regression: an untrusted workspace shows armed none and trusted false", async () => {
    const r = rig({ trusted: () => false });
    await r.schedule.set("root-a", "night");
    expect(r.schedule.diagnostics("root-a")).toMatchObject({ armed: "none", trusted: false, stored: "night" });
  });

  it("no memento yet: memento false and nothing stored", () => {
    const r = rig({ memento: () => undefined });
    expect(r.schedule.diagnostics("root-a")).toMatchObject({ memento: false, stored: "none", keep: DEFAULT_KEEP, armed: "none" });
  });

  it("regression: a commit change records lastTrigger started", async () => {
    const r = rig();
    await r.schedule.set("root-a", "commit");
    await Promise.resolve();
    await r.commit("sha-2");
    expect(r.schedule.diagnostics("root-a").lastTrigger).toMatchObject({ kind: "commit", outcome: "started" });
  });

  it("records why a trigger did not start: a review already running, and a watcher event that moved nothing", async () => {
    const r = rig();
    await r.schedule.set("root-a", "commit");
    await Promise.resolve();
    await r.commit("sha-1");
    expect(r.schedule.diagnostics("root-a").lastTrigger).toMatchObject({ kind: "commit", outcome: "skipped-no-change" });
    r.state.reviewing = true;
    await r.commit("sha-3");
    expect(r.schedule.diagnostics("root-a").lastTrigger).toMatchObject({ outcome: "skipped-reviewing" });
  });

  it("records a nightly skipped as late", async () => {
    const r = rig();
    await r.schedule.set("root-a", "night");
    r.state.now = new Date(2026, 0, 11, 2, 0, 0).getTime() + NIGHT_LATE_MS + 1;
    r.live()[0]!.run();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(r.schedule.diagnostics("root-a").lastTrigger).toMatchObject({ kind: "night", outcome: "skipped-late" });
  });
});

describe("status: a choice either works or says why not (AE-G075)", () => {
  it("regression: a save in an untrusted workspace answers blocked untrusted", async () => {
    const r = rig({ trusted: () => false });
    const answer = await r.schedule.set("root-a", "night");
    expect(answer).toMatchObject({ keep: "night", armed: "none", blocked: "untrusted" });
    expect(answer.nextAt).toBeUndefined();
  });

  it("a root that is not open here is blocked root-not-open, whatever was chosen", async () => {
    const r = rig();
    expect(await r.schedule.set("ghost", "commit")).toMatchObject({ keep: "commit", armed: "none", blocked: "root-not-open" });
  });

  it("regression: after every commit in no repository is blocked on the save's answer", async () => {
    // The watch learns it a tick later: the save's answer waits for it rather than reporting an armed choice.
    const repository = new Promise<boolean>((resolve) => { setTimeout(() => resolve(false), 0); });
    const r = rig({ watchCommits: () => ({ dispose: () => undefined, repository }) });
    const answer = await r.schedule.set("root-a", "commit");
    expect(answer).toMatchObject({ keep: "commit", noRepository: true, armed: "none", blocked: "no-repository" });
  });

  it("the wait for the repository is bounded: a watch that never answers does not hang the save", async () => {
    const r = rig({ watchCommits: () => ({ dispose: () => undefined, repository: new Promise<boolean>(() => undefined) }) });
    const saved = r.schedule.set("root-a", "commit");
    await vi.waitFor(() => expect(r.timers.some((t) => t.ms === REPOSITORY_WAIT_MS)).toBe(true));
    r.timers.find((t) => t.ms === REPOSITORY_WAIT_MS)!.run();
    expect(await saved).toMatchObject({ keep: "commit", armed: "commit" });
  });

  it("regression: the keep card learns the next nightly time from an armed night choice", async () => {
    const r = rig();
    const answer = await r.schedule.set("root-a", "night");
    expect(answer).toMatchObject({ armed: "night", nextAt: new Date(2026, 0, 11, 2, 0, 0).getTime() });
    expect(answer.blocked).toBeUndefined();
  });

  it("an armed commit choice has no next time, and ask arms nothing", async () => {
    const r = rig();
    const commit = await r.schedule.set("root-a", "commit");
    expect(commit).toMatchObject({ armed: "commit" });
    expect(commit.nextAt).toBeUndefined();
    const ask = await r.schedule.set("root-a", "ask");
    expect(ask).toMatchObject({ keep: "ask", armed: "none" });
    expect(ask.blocked).toBeUndefined();
  });

  it("regression: a commit that changed no reviewable file is shown as skipped-no-files", async () => {
    const r = rig({ review: async () => "skipped-no-files" as const });
    await r.schedule.set("root-a", "commit");
    await Promise.resolve();
    await r.commit("sha-2");
    await vi.waitFor(() => expect(r.schedule.status("root-a").last).toMatchObject({ kind: "commit", outcome: "skipped-no-files" }));
  });

  it("records how the review it started ended, on the last automatic review", async () => {
    const r = rig({ review: async () => "done" as const });
    await r.schedule.set("root-a", "commit");
    await Promise.resolve();
    await r.commit("sha-2");
    await vi.waitFor(() => expect(r.schedule.status("root-a").last).toMatchObject({ outcome: "started", runOutcome: "done" }));
  });

  it("a review that rejects ends as failed", async () => {
    const r = rig({ review: () => Promise.reject(new Error("boom")) });
    await r.schedule.set("root-a", "commit");
    await Promise.resolve();
    await r.commit("sha-2");
    await vi.waitFor(() => expect(r.schedule.status("root-a").last).toMatchObject({ outcome: "started", runOutcome: "failed" }));
  });

  it("a watcher event that moved nothing does not replace the last automatic review", async () => {
    const r = rig({ review: async () => "done" as const });
    await r.schedule.set("root-a", "commit");
    await Promise.resolve();
    await r.commit("sha-2");
    await vi.waitFor(() => expect(r.schedule.status("root-a").last).toMatchObject({ runOutcome: "done" }));
    await r.commit("sha-2");
    expect(r.schedule.status("root-a").last).toMatchObject({ outcome: "started", runOutcome: "done" });
    expect(r.schedule.diagnostics("root-a").lastTrigger).toMatchObject({ outcome: "skipped-no-change" });
  });
});
