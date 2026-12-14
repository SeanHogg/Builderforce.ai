import { describe, expect, it, vi } from "vitest";
import type { RunLineage } from "@seanhogg/builderforce-brain-embedded";

const served: Record<number, string[]> = {};
vi.mock("@seanhogg/builderforce-brain-embedded", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@seanhogg/builderforce-brain-embedded")>()),
  servedModelsOf: (key: number) => served[key] ?? [],
  stopRun: vi.fn(),
}));

import { createChildRunHost, type ChildRunHostDeps, type RunSpec } from "./childRunHost";
import type { ChildRuns } from "./childRuns";

/**
 * AE-G089: an owner that never ends (the native participant, a stopped owner with no live children) and a chat that is closed
 * release their flow state (the writers a reviewer avoids) instead of keeping it until the host is disposed; a writer claimed when its
 * spawn is requested counts before its key is known.
 */

const OWNER = { key: 7, rootChatId: 7, name: "Ada", depth: 0 };
const NESTED = { key: 8, rootChatId: 7, name: "Kit", depth: 1 };
const OTHER_CHAT = { key: 9, rootChatId: 9, name: "Bo", depth: 0 };
const LINEAGE = { depth: 1, handle: "a1", label: "child", agent: { name: "Child" } } as unknown as RunLineage;
const req = (role: string, extra: Record<string, unknown> = {}) => ({ label: "x", task: "do it", role, ...extra });
const DISTINCT = { excludeOwnerModel: true } as const;
const live: Array<{ key: number; handle: string }> = [];

function host(busy = false) {
  const start = vi.fn(async () => undefined);
  const deps: ChildRunHostDeps = {
    registry: { liveOf: () => live, liveDescendants: () => live.map(child => child.key), lineageOf: () => undefined, requestStop: vi.fn() } as unknown as ChildRuns,
    specOf: () => ({ chatId: 7, systemPrompt: "base", userTurn: "go", projectId: 3, chatMode: "work", autoApprove: false, model: "owner/model" } as unknown as RunSpec),
    start,
    wakeFailed: vi.fn(),
    isBusy: () => busy,
    autoApproveOf: () => false,
    persistence: {} as ChildRunHostDeps["persistence"],
    announce: vi.fn(),
  };
  return { childHost: createChildRunHost(deps), start, deps };
}
const excluded = (start: ReturnType<typeof vi.fn>, call: number) => (start.mock.calls[call]![0] as RunSpec).excludeModels;

/** A writer of `owner` that served `model`, then a reviewer asked for: what the reviewer avoids says whether the writer is still remembered. */
async function reviewerAvoids(childHost: ReturnType<typeof host>["childHost"], start: ReturnType<typeof vi.fn>, owner: typeof OWNER) {
  await childHost.startChild(owner.key + 1000, LINEAGE, owner, req("review", { flowModel: DISTINCT }));
  return excluded(start, start.mock.calls.length - 1);
}

describe("createChildRunHost: releasing what an owner kept (AE-G089)", () => {
  it("regression: closing the chat releases an owner that never ended - no ownerEnded, children still unknown to the host", async () => {
    const { childHost, start } = host();
    served[50] = ["w/writer"];
    await childHost.startChild(50, LINEAGE, OWNER, req("code"));
    // Without the chat-closed hook the writer is remembered for as long as the host lives.
    expect(await reviewerAvoids(childHost, start, OWNER)).toEqual(["owner/model", "w/writer"]);
    childHost.chatClosed?.(7);
    expect(await reviewerAvoids(childHost, start, OWNER)).toEqual(["owner/model"]);
  });

  it("regression: closing a chat releases every owner of its tree, a nested one included, and no other chat's", async () => {
    const { childHost, start } = host();
    served[51] = ["w/nested"];
    served[52] = ["w/other"];
    await childHost.startChild(51, LINEAGE, NESTED, req("code"));
    await childHost.startChild(52, LINEAGE, OTHER_CHAT, req("code"));
    childHost.chatClosed?.(7);
    expect(await reviewerAvoids(childHost, start, NESTED)).toEqual(["owner/model"]);
    expect(await reviewerAvoids(childHost, start, OTHER_CHAT)).toEqual(["owner/model", "w/other"]);
  });

  it("regression: Stop on an owner with no live children retires its flow state (it will never end on this host)", async () => {
    const { childHost, start } = host();
    served[53] = ["w/writer"];
    await childHost.startChild(53, LINEAGE, OWNER, req("code"));
    childHost.stop(OWNER.key);
    expect(await reviewerAvoids(childHost, start, OWNER)).toEqual(["owner/model"]);
  });

  it("Stop on an owner with a live child keeps its state: that child's report may still wake it", async () => {
    const { childHost, start } = host();
    served[54] = ["w/writer"];
    await childHost.startChild(54, LINEAGE, OWNER, req("code"));
    live.push({ key: 99, handle: "a9" });
    try {
      childHost.stop(OWNER.key);
      expect(await reviewerAvoids(childHost, start, OWNER)).toEqual(["owner/model", "w/writer"]);
    } finally {
      live.length = 0;
    }
  });
});

describe("createChildRunHost: a writer claimed when its spawn is requested", () => {
  it("regression: a reviewer waits for a claimed writer that has no key yet, then excludes the model of the child it binds to", async () => {
    const { childHost, start } = host();
    delete served[60];
    const claim = childHost.claimWriter!(OWNER);
    const reviewer = childHost.startChild(61, LINEAGE, OWNER, req("review", { flowModel: DISTINCT }));
    await new Promise((resolve) => setTimeout(resolve, 40));
    // The writer is not approved yet: the reviewer has not started.
    expect(start).not.toHaveBeenCalled();
    served[60] = ["w/late"];
    const writer = childHost.startChild(60, LINEAGE, OWNER, req("code", { writerClaim: claim }));
    await reviewer;
    expect(excluded(start, start.mock.calls.length - 1)).toEqual(["owner/model", "w/late"]);
    await writer;
  });

  it("regression: a claim whose spawn is declined (done) releases the reviewer", async () => {
    const { childHost, start } = host();
    childHost.claimWriter!(OWNER).done();
    const startedAt = Date.now();
    await childHost.startChild(62, LINEAGE, OWNER, req("review", { flowModel: DISTINCT }));
    expect(Date.now() - startedAt).toBeLessThan(40);
    expect(start).toHaveBeenCalledTimes(1);
  });
});

describe("createChildRunHost: a claim made before a Stop or close", () => {
  it("regression: a claim bound to a discarded flow state is ignored and settled, and the live state counts the real writer itself", async () => {
    const { childHost, start } = host();
    delete served[80];
    const claim = childHost.claimWriter!(OWNER);
    const bind = vi.spyOn(claim, "bind");
    const done = vi.spyOn(claim, "done");
    childHost.chatClosed?.(7);
    let finishWriter!: () => void;
    start.mockImplementationOnce(() => new Promise<undefined>((resolve) => { finishWriter = () => resolve(undefined); }));
    const writer = childHost.startChild(80, LINEAGE, OWNER, req("code", { writerClaim: claim }));
    // The stale claim is settled (never leaked) and not bound: it belongs to a state nobody reads any more.
    expect(bind).not.toHaveBeenCalled();
    expect(done).toHaveBeenCalledTimes(1);
    const reviewer = childHost.startChild(81, LINEAGE, OWNER, req("review", { flowModel: DISTINCT }));
    await new Promise((resolve) => setTimeout(resolve, 40));
    // The live state tracks the real writer (no served turn yet), so the reviewer waits for it.
    expect(start).toHaveBeenCalledTimes(1);
    served[80] = ["w/late"];
    await reviewer;
    expect(excluded(start, start.mock.calls.length - 1)).toEqual(["owner/model", "w/late"]);
    finishWriter();
    await writer;
  });
});

describe("createChildRunHost: a disposed session is a SOFT close, delete/archive the hard one", () => {
  it("regression: disposing the session while the owner run is live keeps its writers, so a reviewer still excludes their model", async () => {
    const { childHost, start } = host();
    served[70] = ["w/writer"];
    await childHost.startChild(70, LINEAGE, OWNER, req("code"));
    live.push({ key: 99, handle: "a9" });
    try {
      childHost.chatDisposed?.(7);
      expect(await reviewerAvoids(childHost, start, OWNER)).toEqual(["owner/model", "w/writer"]);
    } finally {
      live.length = 0;
    }
  });

  it("regression: disposing the session retires an idle owner (nothing live, nothing unreported)", async () => {
    const { childHost, start } = host();
    served[71] = ["w/writer"];
    await childHost.startChild(71, LINEAGE, OWNER, req("code"));
    childHost.chatDisposed?.(7);
    expect(await reviewerAvoids(childHost, start, OWNER)).toEqual(["owner/model"]);
  });

  it("regression: a dispose while the owner run is busy does not abort a reviewer's pending wait", async () => {
    const { childHost, start } = host(true);
    delete served[72];
    const claim = childHost.claimWriter!(OWNER);
    const reviewer = childHost.startChild(73, LINEAGE, OWNER, req("review", { flowModel: DISTINCT }));
    childHost.chatDisposed?.(7);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(start).not.toHaveBeenCalled();
    served[72] = ["w/late"];
    await childHost.startChild(72, LINEAGE, OWNER, req("code", { writerClaim: claim }));
    await reviewer;
    expect(excluded(start, start.mock.calls.length - 1)).toEqual(["owner/model", "w/late"]);
  });

  it("regression: delete/archive (chatClosed) is the hard release and stops the chat's live children", async () => {
    const { childHost, deps } = host();
    live.push({ key: 99, handle: "a9" });
    try {
      await childHost.startChild(74, LINEAGE, OWNER, req("code"));
      childHost.chatClosed?.(7);
      expect(deps.registry.requestStop).toHaveBeenCalledWith(99);
    } finally {
      live.length = 0;
    }
  });
});
