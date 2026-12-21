/**
 * The identity bind a run awaits before turn 1 is bounded (PRD 36): `chatIdentity` reaches
 * over the network, and a slow or unreachable endpoint must not hold the run. The bound is
 * on `bindIdentityWithin` in `brainRunHost.ts`; on a timeout — or a rejected bind, the same
 * shape the production port reports — the run degrades to the UNBOUND identity and proceeds
 * on the local path instead of hanging.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryLocalFirstStore, type EntityDestination } from "@builderforce/local-first";
import { recordRunStarted } from "../run/runRecovery";

const seen = vi.hoisted(() => ({ requests: [] as Array<Record<string, unknown>> }));

vi.mock("@seanhogg/builderforce-brain-embedded", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@seanhogg/builderforce-brain-embedded")>();
  return {
    ...actual,
    startRun: (key: number, req: Record<string, unknown>) => {
      seen.requests.push(req);
      return actual.startRun(key, req as never);
    },
  };
});

const { resetBrainRunStore } = await import("@seanhogg/builderforce-brain-embedded");
const { createLocalBrainPersistence, createLocalChatIdentity, getRunSnapshot } = await import("@seanhogg/builderforce-brain-embedded");
const { fakeGateway } = await import("../../harness/fakeGateway");
const { createBrainRunHost, CHAT_IDENTITY_TIMEOUT_MS } = await import("./brainRunHost");
const { transientRunPersistence } = await import("../native/nativeRunStream");

beforeEach(() => {
  resetBrainRunStore();
  seen.requests.length = 0;
});

function hostFor(chatIdentity: (chatId: number) => Promise<{ serverChatId: number | null; clientChatId?: string }>) {
  const gateway = fakeGateway([{ text: "ok" }]);
  return createBrainRunHost({
    tools: async () => [],
    workspaceRoot: () => "/workspace",
    stream: async () => gateway.stream as never,
    persistence: transientRunPersistence(),
    evermind: () => undefined,
    labels: { blockedByPolicy: (r: string) => `blocked: ${r}` },
    chatIdentity,
  } as never);
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

describe("the identity bind a run awaits before turn 1", () => {
  it("keeps the live VS Code run key when its chat and execution receive server mappings", async () => {
    const store = createMemoryLocalFirstStore();
    const deviceId = "editor-identity-test";
    const destination: EntityDestination = { kind: "bound", accountId: "owner", tenantId: "tenant" };
    const persistence = createLocalBrainPersistence({ store, deviceId, summarizeUnavailable: "unavailable" });
    const chat = await persistence.createChat({ title: "Offline run" });
    const chatId = Number(chat.id);
    const runId = crypto.randomUUID();
    await recordRunStarted(store, { deviceId }, { runId, chatId: String(chatId), destination });

    const gateway = fakeGateway([{ text: "Still the same run." }]);
    const entered = deferred();
    const finish = deferred();
    const identity = createLocalChatIdentity({
      store, deviceId, port: { destination: () => destination, allowed: () => true, createServerChat: async () => 991 },
    });
    const host = createBrainRunHost({
      tools: async () => [],
      workspaceRoot: () => "/workspace",
      stream: async () => async (options, handlers) => {
        entered.resolve();
        await finish.promise;
        return gateway.stream(options, handlers);
      },
      persistence,
      evermind: () => undefined,
      labels: { blockedByPolicy: (reason) => reason },
    });
    const started = host.start({ chatId, systemPrompt: "s", userTurn: "Explain this project", autoApprove: true, evermind: false });
    try {
      await entered.promise;
      expect(getRunSnapshot(chatId).running).toBe(true);
      expect(await identity.bind(chatId)).toBe(991);
      await store.transact(async (tx) => {
        await tx.putMapping({ entityType: "execution", clientEntityId: runId, serverId: "992", serverVersion: 1, destination });
      });
      expect(getRunSnapshot(chatId).running).toBe(true);
      expect(getRunSnapshot(991).running).toBe(false);
      expect(getRunSnapshot(992).running).toBe(false);
    } finally {
      finish.resolve();
      await started;
    }

    const restarted = createMemoryLocalFirstStore(await store.export());
    const restartedIdentity = createLocalChatIdentity({
      store: restarted, deviceId, port: { destination: () => destination, allowed: () => false, createServerChat: async () => null },
    });
    expect(await restartedIdentity.localIdFor(991)).toBe(chatId);
    await expect(restarted.read((tx) => tx.mapping("execution", runId, destination))).resolves.toMatchObject({ clientEntityId: runId, serverId: "992" });
    await expect(persistence.getMessages(chatId)).resolves.toEqual(expect.arrayContaining([expect.objectContaining({ role: "assistant", content: "Still the same run." })]));
  });

  it("names the bound server chat when the bind resolves in time", async () => {
    const host = hostFor(async () => ({ serverChatId: 991, clientChatId: "client-abc" }));
    await host.start({ chatId: 7201, systemPrompt: "s", userTurn: "hi", autoApprove: true, evermind: false });

    expect(seen.requests).toHaveLength(1);
    expect(seen.requests[0]).toMatchObject({ serverChatId: 991, clientChatId: "client-abc" });
  });

  it("degrades to the unbound identity (local path) when the bind hangs past the timeout", async () => {
    vi.useFakeTimers();
    try {
      const chatIdentity = vi.fn(async (): Promise<{ serverChatId: number | null }> => new Promise(() => undefined));
      const host = hostFor(chatIdentity);
      const settled = host.start({ chatId: 7202, systemPrompt: "s", userTurn: "hi", autoApprove: true, evermind: false });
      // Let the real gateway script and the setup ticks run; the bind itself never resolves.
      await vi.advanceTimersByTimeAsync(CHAT_IDENTITY_TIMEOUT_MS + 1);

      await settled; // does NOT hang past the timeout — the run settles
      expect(chatIdentity).toHaveBeenCalledTimes(1);
      expect(seen.requests).toHaveLength(1);
      // Unbound: NO serverChatId named, so the run runs on the local chat id.
      expect(seen.requests[0]).not.toHaveProperty("serverChatId");
      expect(seen.requests[0]).not.toHaveProperty("clientChatId");
    } finally {
      vi.useRealTimers();
    }
  });

  it("degrades to the unbound identity when the bind rejects — never fails the run", async () => {
    const host = hostFor(async () => {
      throw new Error("network unreachable");
    });
    await host.start({ chatId: 7203, systemPrompt: "s", userTurn: "hi", autoApprove: true, evermind: false });

    expect(seen.requests).toHaveLength(1);
    expect(seen.requests[0]).not.toHaveProperty("serverChatId");
  });

  it("honours a shorter port-level timeout when one is set", async () => {
    vi.useFakeTimers();
    try {
      const gateway = fakeGateway([{ text: "ok" }]);
      const host = createBrainRunHost({
        tools: async () => [],
        workspaceRoot: () => "/workspace",
        stream: async () => gateway.stream as never,
        persistence: transientRunPersistence(),
        evermind: () => undefined,
        labels: { blockedByPolicy: (r: string) => `blocked: ${r}` },
        chatIdentityTimeoutMs: 50,
        chatIdentity: async () => new Promise(() => undefined),
      } as never);
      const settled = host.start({ chatId: 7204, systemPrompt: "s", userTurn: "Explain this project", autoApprove: true, evermind: false });
      await vi.advanceTimersByTimeAsync(60);

      await settled;
      expect(seen.requests).toHaveLength(1);
      expect(seen.requests[0]).not.toHaveProperty("serverChatId");
    } finally {
      vi.useRealTimers();
    }
  });
});
