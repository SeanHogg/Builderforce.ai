/**
 * The editor's screens on a real sync queue: a usage row whose model cannot be decided yet waits, everything else goes
 * up past it, and the pass ends.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  countLivePending, createMemoryLocalFirstStore, createPlatformPolicy, createSyncCoordinator, newLocalRecord, queueImport,
  type EntityDestination, type LocalRecord, type SyncPushBatch,
} from "@builderforce/local-first";
import { tenantCatalogRows } from "@seanhogg/builderforce-local-inference";
import { bindHostLogSink } from "../host/hostLog";
import { NO_REGISTERED_MODELS } from "../models/registeredModels";
import { installTenantModelRows, type TenantModelRows } from "../models/tenantModelRows";
import { installEditorWorkspace } from "../models/workspaceModelOwner";
import { messageForWorkspace } from "./messageForWorkspace";
import { drainSync } from "./syncDrain";
import { usageScreen } from "./usageForWorkspace";

const HERE: EntityDestination = { kind: "bound", platformInstance: "https://api.example.test", tenantId: "8" };
const ROWS = tenantCatalogRows([{ id: "own1", format: "gguf", files: [{ path: "model.gguf", bytes: 6 }] }]);
const OWN = "local/bfi-serve/tenant/own1";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const usage = (model: string) => ({ model, promptTokens: 10, savedCostMc: 7 });

/** The editor: the workspace in use, and the one its models were read for. */
const editor = { inUse: 8, readFor: 8 as number | undefined };
const log = vi.fn();
const undo: Array<() => void> = [];
beforeEach(() => {
  Object.assign(editor, { inUse: 8, readFor: 8 });
  log.mockClear();
  undo.push(
    bindHostLogSink(log),
    installTenantModelRows({ rows: () => (editor.readFor === editor.inUse ? ROWS : []), registered: () => NO_REGISTERED_MODELS, readFor: () => editor.readFor } as unknown as TenantModelRows),
    installEditorWorkspace({ tenantId: () => editor.inUse, hasProject: () => false }),
  );
});
afterEach(() => { for (const off of undo.splice(0)) off(); });

function setup() {
  const store = createMemoryLocalFirstStore();
  const pushed: SyncPushBatch[] = [];
  let log: LocalRecord[] = [];
  const during = { pull: () => {} };
  const coordinator = createSyncCoordinator({
    store, deviceId: "d", policy: createPlatformPolicy({ synchronize: true }), lease: { run: (_owner, work) => work() },
    outgoing: { usage: usageScreen, message: messageForWorkspace },
    transport: {
      async push(batch) {
        pushed.push(structuredClone(batch));
        log.push(...batch.events.map((e): LocalRecord => ({
          id: e.clientEntityId, entityType: e.entityType, schemaVersion: 1, version: 3, destination: HERE, occurredAt: e.occurredAt, updatedAt: e.occurredAt,
          payload: e.payload, provenance: { deviceId: "d", source: "imported" },
        })));
        return batch.events.map((event) => ({ eventId: event.eventId, status: "accepted" as const, receivedAt: "2026-01-01T00:00:01.000Z", serverVersion: 3 }));
      },
      async pull() {
        during.pull();
        const records = log;
        log = [];
        return { records };
      },
    },
  });
  const queue = (n: number, entityType: "usage" | "message", payload: unknown) => store.transact(async (tx) => {
    const row = { ...newLocalRecord({ id: uuid(n), entityType, payload, deviceId: "d" }), destination: HERE };
    await tx.put(row);
    await queueImport(tx, row);
  });
  const rounds = vi.fn(({ pull }: { pull: boolean }) => coordinator.synchronize(HERE, { pull }));
  const pass = () => drainSync({ round: rounds, pending: () => store.read((tx) => countLivePending(tx, HERE)) });
  const payloads = () => pushed.flatMap((batch) => batch.events.map((event) => event.payload));
  return { store, during, queue, rounds, pass, payloads };
}

describe("usage of a private model whose owner is not known yet", () => {
  it("regression: a workspace switch during the pull costs no row its model's name", async () => {
    const { during, queue, pass, payloads } = setup();
    for (let n = 1; n <= 3; n++) await queue(n, "usage", usage(OWN));
    await queue(4, "usage", usage("openai/gpt"));
    during.pull = () => { editor.inUse = 9; editor.readFor = undefined; };
    await pass();
    expect(payloads()).toEqual([usage("openai/gpt")]);
    during.pull = () => undefined;
    Object.assign(editor, { inUse: 8, readFor: 8 });
    await pass();
    expect(payloads().slice(1)).toEqual([1, 2, 3].map(() => usage(OWN)));
  });

  it("regression: rows wait while the list is unread, a pass that holds everything ends, and it is said once", async () => {
    editor.readFor = undefined;
    const { queue, rounds, pass, payloads } = setup();
    for (let n = 1; n <= 3; n++) await queue(n, "usage", usage(OWN));
    for (let i = 0; i < 3; i++) expect(await pass()).toMatchObject({ rounds: 1, more: false });
    expect(rounds).toHaveBeenCalledTimes(3);
    expect(payloads()).toEqual([]);
    expect(log.mock.calls).toEqual([[expect.stringContaining("waiting")]]);
    expect(JSON.stringify(log.mock.calls)).not.toContain("own1");
    editor.readFor = 8;
    await pass();
    expect(payloads()).toEqual([1, 2, 3].map(() => usage(OWN)));
  });

  it("a model the read list does not name does not wait", async () => {
    const { queue, pass, payloads } = setup();
    await queue(1, "usage", usage("local/bfi-serve/tenant/foreign1"));
    await pass();
    expect(payloads()).toEqual([usage("local/bfi-serve/unknown")]);
  });

  it("regression: a synced message goes up screened at once and stays as it is on the device, also after the echo", async () => {
    editor.readFor = undefined;
    const { store, queue, pass, payloads } = setup();
    const said = { chatClientId: "c", eventKey: "k", message: { role: "assistant", content: "hi", metadata: JSON.stringify({ provenance: { model: OWN } }) } };
    await queue(1, "message", said);
    await pass();
    expect(JSON.stringify(payloads())).toContain("local/bfi-serve/unknown");
    expect(JSON.stringify(payloads())).not.toContain("own1");
    expect(await store.read((tx) => tx.get("message", uuid(1)))).toMatchObject({ payload: said, version: 3 });
  });
});
