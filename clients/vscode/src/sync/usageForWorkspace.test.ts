import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemoryLocalFirstStore, createPlatformPolicy, newLocalRecord, queueImport, type EntityDestination, type SyncPushBatch } from "@builderforce/local-first";
import { tenantCatalogRows } from "@seanhogg/builderforce-local-inference";

const HERE: EntityDestination = { kind: "bound", platformInstance: "https://api.example.test", tenantId: "8" };
const h = vi.hoisted(() => ({ store: undefined as unknown, fetch: vi.fn(), refresh: vi.fn(async () => false) }));
vi.mock("vscode", () => ({}));
vi.mock("../host/hostLog", () => ({ hostLog: vi.fn() }));
vi.mock("../bfApi", () => ({ getTenantJwt: async () => "jwt" }));
vi.mock("../auth/chatAccount", () => ({ chatAccountDestination: () => HERE, invalidateServerChatSpend: vi.fn() }));
vi.mock("../gateway/gateway", () => ({ getBaseUrl: () => "https://api.example.test" }));
vi.mock("../localFirst/localFirstStore", () => ({ localBrainApplication: () => ({ store: h.store, deviceId: "d" }) }));
vi.mock("../platform/platformPolicy", () => ({ platformFetch: h.fetch, platformPolicy: () => createPlatformPolicy({ synchronize: true }) }));
vi.mock("../project/projectState", () => ({ getSelectedProject: () => undefined, onProjectChange: () => ({ dispose: () => undefined }) }));
vi.mock("./editorPresenceHeaders", () => ({ BACKGROUND_BEAT_MS: 900_000, editorPresenceHeaders: () => ({}), extensionVersionOf: () => "0" }));
// The chats' bind is the linked package's and is not what is tested: the rows are queued bound already.
vi.mock("@seanhogg/builderforce-brain-embedded", () => ({ bindChatHistoryForSync: async () => undefined }));

import { installChatSync } from "../chat/chatSyncHost";
import { NO_REGISTERED_MODELS } from "../models/registeredModels";
import { installTenantModelRows, type TenantModelRows } from "../models/tenantModelRows";
import { installEditorWorkspace } from "../models/workspaceModelOwner";
import { usageForWorkspace } from "./usageForWorkspace";

const ROWS = tenantCatalogRows([{ id: "own1", format: "gguf", files: [{ path: "model.gguf", bytes: 6 }] }]);
const OWN = ROWS[0]!.ref;
const FOREIGN = "local/bfi/tenant-foreign1";
const usage = (model: string) => ({ model, route: "local", promptTokens: 10, completionTokens: 5, savedCostMc: 7 });

const undo: Array<() => void> = [];
afterEach(() => {
  for (const off of undo.splice(0)) off();
  vi.useRealTimers();
});
/** The editor in workspace 8, which owns {@link OWN}. */
function editor() {
  undo.push(
    installTenantModelRows({ rows: () => ROWS, registered: () => NO_REGISTERED_MODELS, readFor: () => 8, refresh: h.refresh } as unknown as TenantModelRows),
    installEditorWorkspace({ tenantId: () => 8, hasProject: () => false }),
  );
}

describe("usageForWorkspace", () => {
  it("names the account's own model, a catalog model and a provider's; books any other under its engine", () => {
    editor();
    for (const model of [OWN, "local/bfi/qwen3-4b", "direct/openai/gpt"]) expect(usageForWorkspace(usage(model), HERE)).toEqual(usage(model));
    expect(usageForWorkspace(usage(FOREIGN), HERE)).toEqual(usage("local/bfi/unknown"));
    expect(usageForWorkspace(usage("project_evermind:99"), HERE)).toEqual(usage("auto"));
    // A row bound to an account that is not the one in use: nothing here shows what that one owns.
    expect(usageForWorkspace(usage(OWN), { ...HERE, tenantId: "7" })).toEqual(usage("local/bfi/unknown"));
  });

  it("leaves a payload that names no model alone", () => {
    expect(usageForWorkspace(null, HERE)).toBeNull();
    expect(usageForWorkspace({ promptTokens: 1 }, HERE)).toEqual({ promptTokens: 1 });
  });

  it("regression: the editor's chat sync never sends another workspace's model, for rows already journaled too", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    editor();
    const store = createMemoryLocalFirstStore();
    h.store = store;
    const ids = [1, 2].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
    await store.transact(async (tx) => {
      for (const [at, model] of [FOREIGN, OWN].entries()) {
        const row = { ...newLocalRecord({ id: ids[at]!, entityType: "usage", payload: usage(model), deviceId: "d" }), destination: HERE };
        await tx.put(row);
        await queueImport(tx, row);
      }
    });
    const batches: SyncPushBatch[] = [];
    h.fetch.mockImplementation(async (url: string, init: { body: string }) => {
      const push = url.endsWith("/push");
      const body = JSON.parse(init.body) as SyncPushBatch;
      if (push) {
        // Which models are the workspace's was read before anything was sent.
        expect(h.refresh).toHaveBeenCalled();
        batches.push(body);
      }
      const receipts = push ? body.events.map((event) => ({ eventId: event.eventId, status: "accepted", receivedAt: "2026-01-01T00:00:00.000Z" })) : [];
      return { ok: true, status: 200, json: async () => (push ? { receipts } : { records: [] }) };
    });
    const sync = installChatSync({ secrets: {} } as never);
    undo.push(() => sync.dispose());
    await vi.waitFor(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
      expect(batches).toHaveLength(1);
    });
    expect(batches[0]!.events.map((event) => event.payload)).toEqual([usage("local/bfi/unknown"), usage(OWN)]);
    expect(JSON.stringify(batches)).not.toContain("foreign1");
    // The device keeps what served.
    expect((await store.read((tx) => tx.get("usage", ids[0]!)))!.payload).toEqual(usage(FOREIGN));
  });
});
