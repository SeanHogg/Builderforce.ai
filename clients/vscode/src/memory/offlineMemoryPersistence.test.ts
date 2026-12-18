/**
 * MEM-03 (editor host): a memory fact written with the network down survives an IDE restart, is recalled in its own
 * project and owner scope only, and reaches the platform as ONE logical fact on reconnect.
 *
 * Every store here is the production VSIX store (`createDurableLocalFirstStore` with the extension's partitions) over a
 * real temporary directory, except the one standing in for the previous VSIX's unpartitioned v3 journal. A "restart" is a brand-new store object over the same directory: nothing in memory
 * survives. The write goes through the Workspace Memory MCP tools; the reconnect through the shared sync coordinator.
 * The platform is `createFakeMemoryFactServer`: no socket is opened.
 */
import nodeFs from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import nodePath from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createMemoryLocalFirstStore, encodeJournalFrame, newLocalRecord, PROJECT_MEMORY_FACT_KIND,
  projectMemoryFactId, readLocalScopedMemoryFacts, writeLocalScopedMemoryFacts,
  type EntityDestination, type LocalFirstStore,
} from "@builderforce/local-first";
import { createFakeMemoryFactServer, OFFLINE_FETCH_ERROR } from "@builderforce/local-first/testing";
import { createDurableLocalFirstStore } from "../localFirst/durableLocalFirstStore";
import { LEGACY_JOURNAL_FILE } from "../localFirst/localFirstJournalIo";
import { activePartitions, VSIX_KNOWN_PARTITIONS } from "../localFirst/localFirstPartitionRegistry";
import { createProjectMemoryMcpTools } from "./projectMemoryMcp";

type Bound = Extract<EntityDestination, { kind: "bound" }>;

const DEVICE = "device-ide";
const STATEMENT = "The release build signs the artifact before upload.";
const project: Bound = { kind: "bound", platformInstance: "https://example.test", tenantId: "7", projectId: "41" };
const otherProject: Bound = { ...project, projectId: "42" };
const otherOwner: Bound = { ...project, tenantId: "8" };
const factId = projectMemoryFactId(project, "build");

const directories: string[] = [];

async function directory(): Promise<string> {
  const created = await mkdtemp(nodePath.join(tmpdir(), "bf-offline-memory-"));
  directories.push(created);
  return created;
}

afterEach(async () => {
  await Promise.all(directories.splice(0).map((root) => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 })));
});

/** The store the extension opens (`createVsCodeLocalFirstStore`), over `root`. */
const open = (root: string) => createDurableLocalFirstStore(root, {
  partitions: VSIX_KNOWN_PARTITIONS,
  activePartitions: (declared) => activePartitions(declared),
});

function memoryTool(store: LocalFirstStore, active: Bound = project) {
  const tools = createProjectMemoryMcpTools({ store, deviceId: DEVICE, activeProject: () => active, mayWrite: async () => true });
  return (legacyName: string) => tools.find((tool) => tool.legacyName === legacyName)!;
}

const remember = (store: LocalFirstStore) => memoryTool(store)("memory_remember").run({ projectId: 41, key: "build", content: STATEMENT });
const recalled = (store: LocalFirstStore, active: Bound = project) =>
  memoryTool(store, active)("memory_get").run({ projectId: Number(active.projectId), key: "build" });
const pendingOf = (store: LocalFirstStore) => store.read((tx) => tx.pending(project));

describe("MEM-03 editor: offline memory persistence", { timeout: 30_000 }, () => {
  it("acknowledges an offline write only once its scope and version are on disk, recalls it in its own scope after a restart, and keeps ONE logical fact through a lost response and a redelivery", async () => {
    const root = await directory();
    const server = createFakeMemoryFactServer();
    {
      const store = open(root);
      await expect(server.coordinator(store, DEVICE).synchronize(project)).rejects.toThrow(OFFLINE_FETCH_ERROR);
      expect(await remember(store)).toBe('Remembered "build".');
      // The acknowledgement came after the commit: an independent reader of the directory already has scope and version.
      const witness = open(root);
      expect(await witness.read((tx) => tx.get(PROJECT_MEMORY_FACT_KIND, factId))).toMatchObject({
        destination: project, version: 1, payload: { key: "build", statement: STATEMENT },
      });
      expect(await pendingOf(witness)).toMatchObject([{
        clientEntityId: factId, idempotencyKey: `${PROJECT_MEMORY_FACT_KIND}:${factId}:1`, operation: "import", destination: project,
      }]);
      await expect(server.coordinator(store, DEVICE).synchronize(project)).rejects.toThrow(OFFLINE_FETCH_ERROR);
    }
    expect(server.attempts()).toBe(2);
    expect(server.deliveries()).toEqual([]);

    // Restart: a new store object over the same directory.
    const store = open(root);
    expect(await memoryTool(store)("memory_recall").run({ projectId: 41, query: "artifact upload" })).toEqual(expect.stringContaining(STATEMENT));
    expect(await recalled(store)).toEqual(expect.stringContaining(STATEMENT));
    expect(await recalled(store, otherProject)).toEqual(expect.stringContaining("No memory found"));
    expect(await recalled(store, otherOwner)).toEqual(expect.stringContaining("No memory found"));
    expect(await readLocalScopedMemoryFacts(store, otherOwner)).toEqual([]);
    // A caller that retries the acknowledged write after the restart queues nothing new.
    expect(await remember(store)).toBe('Remembered "build".');
    const [queued, ...extra] = await pendingOf(store);
    expect(extra).toEqual([]);

    // Reconnect: the first push lands but its response is lost, so the retry redelivers the SAME queued event.
    server.reconnect({ loseResponses: 1 });
    await expect(server.coordinator(store, DEVICE).synchronize(project)).rejects.toThrow(OFFLINE_FETCH_ERROR);
    expect(await pendingOf(store)).toMatchObject([{ eventId: queued!.eventId }]);
    await server.coordinator(store, DEVICE).synchronize(project);
    expect(await pendingOf(store)).toEqual([]);
    // A second duplicate delivery of the same write, as a retrying proxy would make.
    expect(server.deliver({ batchId: "replay", protocolVersion: 1, deviceId: DEVICE, destination: project, events: [queued!] }))
      .toMatchObject([{ status: "duplicate" }]);
    expect(server.deliveries()).toEqual([queued!.eventId, queued!.eventId, queued!.eventId]);
    expect(server.facts()).toEqual([{ id: factId, statement: STATEMENT, version: 1, applied: 1 }]);

    // Another restart sends nothing more and still recalls the fact.
    const reopened = open(root);
    await server.coordinator(reopened, DEVICE).synchronize(project);
    expect(server.deliveries()).toHaveLength(3);
    expect(await recalled(reopened)).toEqual(expect.stringContaining(STATEMENT));
  });

  it("reopens with nothing when a crash tore the write's journal frame, and the retried write then holds ONE fact and ONE queued event", async () => {
    const root = await directory();
    const writer = open(root);
    // An unrelated committed row first, so the journal holds a whole frame before the one the crash cuts.
    await writer.transact(async (tx) => {
      await tx.put(newLocalRecord({ id: "warm", entityType: "ticket", payload: { title: "warm" }, deviceId: DEVICE }));
    });
    const before = nodeFs.statSync(writer.journalFile).size;
    await remember(writer);
    const written = nodeFs.readFileSync(writer.journalFile);
    const torn = before + Math.floor((written.byteLength - before) / 2);
    expect(torn).toBeGreaterThan(before);
    nodeFs.writeFileSync(writer.journalFile, written.subarray(0, torn));

    const store = open(root);
    expect(await store.read((tx) => tx.get(PROJECT_MEMORY_FACT_KIND, factId))).toBeUndefined();
    expect(await pendingOf(store)).toEqual([]);
    expect(await recalled(store)).toEqual(expect.stringContaining("No memory found"));
    await remember(store);
    await remember(store);
    expect(await readLocalScopedMemoryFacts(store, project)).toMatchObject([{ id: factId, statement: STATEMENT, version: 1 }]);
    expect(await pendingOf(store)).toHaveLength(1);
  });

  it("opens a fact queued in the unpartitioned v3 journal with the extension's partitioned store: recalled, ONE queued event, ONE logical fact", async () => {
    const root = await directory();
    // The previous VSIX: `local-first-v3.journal` with no partitions declared.
    const previous = createDurableLocalFirstStore(root);
    await remember(previous);
    const [written, ...more] = await pendingOf(previous);
    expect(more).toEqual([]);

    const store = open(root);
    expect(await recalled(store)).toEqual(expect.stringContaining(STATEMENT));
    expect(await recalled(store, otherOwner)).toEqual(expect.stringContaining("No memory found"));
    expect(await pendingOf(store)).toMatchObject([{ eventId: written!.eventId, idempotencyKey: written!.idempotencyKey, destination: project }]);

    const server = createFakeMemoryFactServer();
    server.reconnect();
    await server.coordinator(store, DEVICE).synchronize(project);
    await server.coordinator(open(root), DEVICE).synchronize(project);
    expect(server.deliveries()).toEqual([written!.eventId]);
    expect(server.facts()).toEqual([{ id: factId, statement: STATEMENT, version: 1, applied: 1 }]);
  });

  it("imports a fact queued in the older v2 journal and syncs it as ONE logical fact through a later edit", async () => {
    const root = await directory();
    // What a VSIX before v3 left on disk: one whole-snapshot frame per commit in `local-first-v2.journal`, imported once into v3.
    const previous = createMemoryLocalFirstStore();
    await writeLocalScopedMemoryFacts(previous, {
      destination: project, deviceId: DEVICE, occurredAt: "2026-11-28T12:00:00.000Z", changes: [{ key: "build", statement: STATEMENT }],
    });
    const legacy = await previous.export();
    nodeFs.writeFileSync(nodePath.join(root, LEGACY_JOURNAL_FILE), encodeJournalFrame(legacy));

    const store = open(root);
    expect(await recalled(store)).toEqual(expect.stringContaining(STATEMENT));
    expect(await recalled(store, otherOwner)).toEqual(expect.stringContaining("No memory found"));
    const [queued, ...extra] = await pendingOf(store);
    expect(extra).toEqual([]);
    expect(queued).toMatchObject({ eventId: legacy.events[0]!.eventId, idempotencyKey: legacy.events[0]!.idempotencyKey, destination: project });

    const server = createFakeMemoryFactServer();
    server.reconnect();
    await server.coordinator(store, DEVICE).synchronize(project);
    await memoryTool(store)("memory_remember").run({ projectId: 41, key: "build", content: "The release build signs and notarizes the artifact." });
    await server.coordinator(open(root), DEVICE).synchronize(project);
    expect(server.facts()).toEqual([{ id: factId, statement: "The release build signs and notarizes the artifact.", version: 2, applied: 2 }]);
    expect(await recalled(open(root))).toEqual(expect.stringContaining("notarizes"));
  });
});
