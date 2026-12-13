/**
 * The host tells the child host an owner run ended in `run()`'s finally — on success and when the run throws — so the child host can
 * retire the owner's flow state once nothing can wake it (`childRunHost.ts`), instead of leaking it or dropping it too early.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const ended = vi.hoisted(() => ({ keys: [] as number[], disposed: 0, closed: [] as number[], disposedChats: [] as number[] }));

vi.mock("../child/childRunHost", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../child/childRunHost")>();
  return {
    ...actual,
    createChildRunHost: (deps: Parameters<typeof actual.createChildRunHost>[0]) => {
      const real = actual.createChildRunHost(deps);
      return {
        ...real,
        ownerEnded: (key: number) => { ended.keys.push(key); real.ownerEnded?.(key); },
        dispose: () => { ended.disposed += 1; real.dispose?.(); },
        chatClosed: (chatId: number) => { ended.closed.push(chatId); real.chatClosed?.(chatId); },
        chatDisposed: (chatId: number) => { ended.disposedChats.push(chatId); real.chatDisposed?.(chatId); },
      };
    },
  };
});

const { resetBrainRunStore } = await import("@seanhogg/builderforce-brain-embedded");
const { fakeGateway } = await import("../../harness/fakeGateway");
const { createBrainRunHost } = await import("./brainRunHost");
const { transientRunPersistence } = await import("../native/nativeRunStream");

beforeEach(() => {
  resetBrainRunStore();
  ended.keys.length = 0;
  ended.disposed = 0;
  ended.closed.length = 0;
  ended.disposedChats.length = 0;
});

function hostWith(extra: Record<string, unknown> = {}) {
  const gateway = fakeGateway([{ text: "ok" }]);
  return createBrainRunHost({
    tools: async () => [],
    workspaceRoot: () => "/workspace",
    stream: async () => gateway.stream as never,
    persistence: transientRunPersistence(),
    evermind: () => undefined,
    labels: { blockedByPolicy: (r: string) => `blocked: ${r}` },
    ...extra,
  } as never);
}

describe("brainRunHost: the owner-run end reaches the child host", () => {
  it("regression: ownerEnded is called with the run key when a run finishes", async () => {
    const host = hostWith();
    await host.start({ chatId: 7301, systemPrompt: "s", userTurn: "hi", autoApprove: true, evermind: false });
    expect(ended.keys).toEqual([7301]);
  });

  it("regression: ownerEnded is called too when the run throws", async () => {
    const host = hostWith({ policyGates: async () => { throw new Error("policy unreadable"); } });
    // `start` reports a run that never started (`run.failed`) and settles, so the finally (and `ownerEnded`) still ran.
    await host.start({ chatId: 7302, systemPrompt: "s", userTurn: "hi", autoApprove: true, evermind: false });
    expect(ended.keys).toEqual([7302]);
  });

  it("regression: closing a chat routes to the child host so an owner that never ends releases its flow state (AE-G089)", () => {
    const host = hostWith();
    host.chatClosed(7303);
    expect(ended.closed).toEqual([7303]);
  });

  it("regression: disposing a chat session is a soft close that reaches the child host, not the hard release", () => {
    const host = hostWith();
    host.chatDisposed(7304);
    expect(ended.disposedChats).toEqual([7304]);
    expect(ended.closed).toEqual([]);
  });

  it("regression: disposing the host disposes the child host's per-owner state", () => {
    const host = hostWith();
    host.dispose();
    expect(ended.disposed).toBe(1);
  });
});
