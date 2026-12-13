/**
 * Closing (deleting / archiving) a chat STOPS the chat's own run first, whether or not the chat ever spawned a sub-agent: a chat with no
 * flow state is invisible to the child host's owner sweep, so the run host's `chatClosed` must stop it itself.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const stopped = vi.hoisted(() => ({ keys: [] as number[] }));

vi.mock("@seanhogg/builderforce-brain-embedded", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@seanhogg/builderforce-brain-embedded")>();
  return {
    ...actual,
    stopRun: (key: number, ...rest: unknown[]) => {
      stopped.keys.push(key);
      return (actual.stopRun as (key: number, ...rest: unknown[]) => unknown)(key, ...rest);
    },
  };
});

const { resetBrainRunStore, isRunning, getRunTrace } = await import("@seanhogg/builderforce-brain-embedded");
const { removeLocalChat } = await import("../chat/chatRemoval");
const { fakeGateway } = await import("../../harness/fakeGateway");
const { createBrainRunHost } = await import("./brainRunHost");
const { transientRunPersistence } = await import("../native/nativeRunStream");

beforeEach(() => {
  resetBrainRunStore();
  stopped.keys.length = 0;
});

function hostWith() {
  const gateway = fakeGateway([{ text: "ok" }]);
  return createBrainRunHost({
    tools: async () => [],
    workspaceRoot: () => "/workspace",
    stream: async () => gateway.stream as never,
    persistence: transientRunPersistence(),
    evermind: () => undefined,
    labels: { blockedByPolicy: (r: string) => `blocked: ${r}` },
  } as never);
}

/** A gateway whose stream never resolves until the run's signal aborts (a model call in flight); `signals` are the ones it was handed. */
function hangingGateway() {
  const signals: AbortSignal[] = [];
  let markCalled!: () => void;
  const called = new Promise<void>((resolve) => { markCalled = resolve; });
  const stream = (opts: { signal?: AbortSignal }) => new Promise<never>((_resolve, reject) => {
    if (opts.signal) signals.push(opts.signal);
    markCalled();
    const abort = (): void => reject(new DOMException("Aborted", "AbortError"));
    if (opts.signal?.aborted) return abort();
    opts.signal?.addEventListener("abort", abort, { once: true });
  });
  return { stream, called, signals };
}

function liveHost(gateway: ReturnType<typeof hangingGateway>) {
  return createBrainRunHost({
    tools: async () => [],
    workspaceRoot: () => "/workspace",
    stream: async () => gateway.stream as never,
    persistence: transientRunPersistence(),
    evermind: () => undefined,
    labels: { blockedByPolicy: (r: string) => `blocked: ${r}` },
  } as never);
}

/** Resolves when `run` settles; fails the assertion (not the suite's clock) when it is still hanging after `ms`. */
async function settlesWithin(run: Promise<unknown>, ms = 3_000): Promise<boolean> {
  return Promise.race([run.then(() => true), new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ms))]);
}

describe("brainRunHost.chatClosed (a live run)", () => {
  it("regression: closing a chat whose owner run is mid model call aborts that run and settles it as stopped", async () => {
    const chatId = 7410;
    const gateway = hangingGateway();
    const host = liveHost(gateway);
    const run = host.start({ chatId, systemPrompt: "s", userTurn: "work", autoApprove: true, evermind: false });
    await gateway.called;
    expect(isRunning(chatId)).toBe(true);

    host.chatClosed(chatId);

    expect(gateway.signals[0]?.aborted).toBe(true);
    expect(await settlesWithin(run)).toBe(true);
    expect(isRunning(chatId)).toBe(false);
    expect(getRunTrace(chatId).some((e) => e.label === "agent.stopped")).toBe(true);
  });

  it("regression: removeLocalChat stops the live run BEFORE deleteChat resolves, so a run still writing cannot outlive the deleted row", async () => {
    const chatId = 7411;
    const gateway = hangingGateway();
    const host = liveHost(gateway);
    const run = host.start({ chatId, systemPrompt: "s", userTurn: "work", autoApprove: true, evermind: false });
    await gateway.called;
    const seenAtDelete: Array<{ aborted: boolean | undefined }> = [];
    const persistence = {
      deleteChat: async () => { seenAtDelete.push({ aborted: gateway.signals[0]?.aborted }); },
      archiveChat: async () => undefined,
    };
    const notified: number[] = [];

    await removeLocalChat("delete", chatId, { runHost: host, persistence, notifyChatDeleted: (id) => { notified.push(id); } });

    expect(seenAtDelete).toEqual([{ aborted: true }]);
    expect(notified).toEqual([chatId]);
    expect(await settlesWithin(run)).toBe(true);
    expect(isRunning(chatId)).toBe(false);
  });
});

describe("brainRunHost.chatClosed", () => {
  it("regression: a chat that never spawned (no flow state) still has its OWN run stopped on close", () => {
    const host = hostWith();
    host.chatClosed(7401);
    expect(stopped.keys).toContain(7401);
  });

  it("regression: the chat's own run is stopped before the owner sweep releases its tree (the first stop is the chat's)", () => {
    const host = hostWith();
    host.chatClosed(7402);
    expect(stopped.keys[0]).toBe(7402);
  });
});
