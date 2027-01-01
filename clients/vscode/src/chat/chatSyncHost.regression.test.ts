import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** The pass of `installChatSync`, driven with its real permit gate and a recording coordinator. */
const world = vi.hoisted(() => ({
  role: "developer",
  rounds: [] as Array<{ push?: boolean; only?: unknown; pull?: boolean }>,
  refuse: false,
  outcome: undefined as unknown,
  pass: (async () => undefined) as () => Promise<unknown>,
  bind: vi.fn(async () => undefined),
}));

vi.mock("vscode", () => ({}));
vi.mock("@builderforce/local-first", async (original) => ({
  ...(await original<typeof import("@builderforce/local-first")>()),
  bindWorkForSync: world.bind,
  createHttpSyncTransport: () => ({}),
  createDeviceStoreCoordinatorLease: () => ({}),
  isBindRefusal: (error: unknown) => (error as Error).message === "refused",
}));
vi.mock("@seanhogg/builderforce-brain-embedded", () => ({ bindChatHistoryForSync: world.bind }));
vi.mock("../bfApi", () => ({ getTenantJwt: async () => `h.${btoa(JSON.stringify({ role: world.role }))}.s` }));
vi.mock("../auth/chatAccount", () => ({
  chatAccountDestination: () => ({ kind: "bound", tenantId: "1" }),
  invalidateServerChatSpend: () => undefined,
}));
vi.mock("../gateway/gateway", () => ({ getBaseUrl: () => "https://api.example.com" }));
vi.mock("../host/hostLog", () => ({ hostLog: () => undefined }));
vi.mock("../sync/installSyncCoordinator", () => ({
  installSyncCoordinator: () => ({
    installed: true,
    started: true,
    coordinator: {
      synchronize: async (_destination: unknown, options: { push?: boolean; only?: unknown; pull?: boolean }) => {
        world.rounds.push(options);
        if (world.refuse && options.push !== false) throw new Error("refused");
        return {};
      },
    },
  }),
}));
vi.mock("../sync/editorPresenceHeaders", () => ({ BACKGROUND_BEAT_MS: 900_000, editorPresenceHeaders: () => ({}), extensionVersionOf: () => "1" }));
// One round per pass: the drain's own behaviour is `syncDrain`'s test.
vi.mock("../sync/syncDrain", () => ({
  drainSync: async (ports: { round(input: { pull: boolean }): Promise<unknown> }) => {
    await ports.round({ pull: true });
    return { more: false };
  },
}));
vi.mock("../sync/messageForWorkspace", () => ({ messageForWorkspace: {} }));
vi.mock("../sync/usageForWorkspace", () => ({ usageScreen: {} }));
vi.mock("../models/tenantModelRows", () => ({ installedTenantModelRows: () => undefined }));
vi.mock("../sync/syncPassScheduler", () => ({
  createPassScheduler: ({ pass }: { pass: () => Promise<unknown> }) => {
    world.pass = pass;
    return { schedule: () => undefined, run: async () => undefined, running: () => false, resumeAt: () => undefined, dispose: () => undefined };
  },
}));
vi.mock("../localFirst/localFirstStore", () => ({
  localBrainApplication: () => ({ deviceId: "d", store: { read: async () => [], subscribe: () => () => undefined } }),
}));
vi.mock("../platform/platformPolicy", () => ({
  platformFetch: vi.fn(),
  platformPolicy: () => ({ allows: () => true, subscribe: () => () => undefined }),
}));
vi.mock("../project/projectState", () => ({ getSelectedProject: () => undefined, onProjectChange: () => ({ dispose: () => undefined }) }));

import { installChatSync } from "./chatSyncHost";

let host: { dispose(): void } | undefined;
const runPass = () => world.pass();

beforeEach(() => {
  world.rounds = [];
  world.refuse = false;
  world.role = "developer";
  world.bind.mockClear();
  host = installChatSync({ secrets: {} } as never);
});
afterEach(() => host?.dispose());

describe("chat sync and the signed-in role", () => {
  it("regression: a role that may not push binds and sends nothing, and still pulls", async () => {
    world.role = "viewer";
    await runPass();
    expect(world.bind).not.toHaveBeenCalled();
    expect(world.rounds).toEqual([expect.objectContaining({ pull: true, push: false })]);
  });

  it("regression: a developer binds chats and work, and pushes", async () => {
    await runPass();
    expect(world.bind).toHaveBeenCalledTimes(2);
    expect(world.rounds[0].push).not.toBe(false);
  });

  it("regression: a refused push steps the scope down and runs again at once", async () => {
    world.refuse = true;
    expect(await runPass()).toEqual({ resumeAt: expect.any(Number) });
    world.refuse = false;
    world.bind.mockClear();
    await runPass();
    // Boards only now: no chats or work are bound, and only boards are offered.
    expect(world.bind).not.toHaveBeenCalled();
    expect(world.rounds[1]).toEqual(expect.objectContaining({ pull: true, only: expect.any(Function) }));
  });
});
