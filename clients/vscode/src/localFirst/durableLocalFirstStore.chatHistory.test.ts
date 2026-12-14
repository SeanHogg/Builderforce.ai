/**
 * DATA SAFETY of the chat history across retention, promotion and the usage fold: the retention table governs usage-like
 * and run-ledger rows only, so every chat and every message is still listed afterwards, and the list is answered from the
 * adopted state (a read never waits for the open's housekeeping).
 */

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import nodePath from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { newLocalRecord } from "@builderforce/local-first";
import { createLocalBrainPersistence } from "@seanhogg/builderforce-brain-embedded";
import { createDurableLocalFirstStore, type DurableLocalFirstStore } from "./durableLocalFirstStore";
import { activePartitions, VSIX_KNOWN_PARTITIONS } from "./localFirstPartitionRegistry";
import { VSIX_JOURNAL_RETENTION } from "./localFirstRetentionRules";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

const OLD = "2020-01-01T00:00:00.000Z";
const production = (root: string, extra: Record<string, unknown> = {}): DurableLocalFirstStore =>
  createDurableLocalFirstStore(root, { partitions: VSIX_KNOWN_PARTITIONS, activePartitions: (declared) => activePartitions(declared), partitionPromotion: true, ...extra });
/** As the host wires it (`localFirstStore.ts`): the history is read as soon as the journal's state is in memory. */
const persistenceOf = (store: DurableLocalFirstStore) =>
  createLocalBrainPersistence({ store: { ...store, read: (work) => store.readWhenLoaded(work) }, deviceId: "d", summarizeUnavailable: "unavailable" });

const history = async (store: DurableLocalFirstStore): Promise<Array<{ title: string; messages: string[] }>> => {
  const persistence = persistenceOf(store);
  const chats = await persistence.listChats({});
  const listed = await Promise.all(chats.map(async (chat) => ({
    title: chat.title as string,
    messages: (await persistence.getMessages(chat.id)).map((message) => message.content as string),
  })));
  return listed.sort((a, b) => a.title.localeCompare(b.title));
};

describe("the chat history survives retention and promotion", { timeout: 60_000 }, () => {
  it("regression: the retention table never governs chats or messages", () => {
    const governed = VSIX_JOURNAL_RETENTION.map((rule) => rule.entityType as string);
    expect(governed).not.toContain("chat");
    expect(governed).not.toContain("message");
  });

  it("regression: after the retention fold and the promotion pass every chat and its messages are still listed", async () => {
    const root = await directory();
    const store = production(root);
    const persistence = persistenceOf(store);
    const expected: Array<{ title: string; messages: string[] }> = [];
    for (const title of ["alpha", "beta", "gamma"]) {
      const chat = await persistence.createChat({ title });
      await persistence.sendMessages(chat.id, [{ role: "user", content: `${title} question` }, { role: "assistant", content: `${title} answer` }]);
      expected.push({ title, messages: [`${title} question`, `${title} answer`] });
    }
    // Rows the retention table DOES govern (expired), and an expired usage row: the folds have real work to do.
    await store.transact(async (tx) => {
      await tx.put({ ...newLocalRecord({ id: "gate-old", entityType: "run-outcome", payload: { kind: "gate" }, deviceId: "d" }), occurredAt: OLD, updatedAt: OLD });
      await tx.put({ ...newLocalRecord({ id: "u1", entityType: "usage", payload: { clientChatId: "c1", tokens: 5 }, deviceId: "d" }), occurredAt: OLD, updatedAt: OLD });
    });
    await store.flush();
    expect(await history(store)).toEqual(expected);

    // Reopen with every fold forced on: the open's retention fold, the promotion pass, partition folds.
    const reopened = production(root, { compaction: { maxFrames: 1 }, partitionCompaction: { maxFrames: 1 } });
    expect(await history(reopened)).toEqual(expected); // answered from the adopted state, before the open finished
    await reopened.flush();
    expect(await history(reopened)).toEqual(expected);
    expect(await reopened.read((tx) => tx.get("run-outcome", "gate-old"))).toBeUndefined(); // the fold really ran
    expect(await history(production(root))).toEqual(expected); // and a cold open still lists everything
  });
});

const directory = async (): Promise<string> => {
  const root = await mkdtemp(nodePath.join(tmpdir(), "bf-chat-history-"));
  directories.push(root);
  return root;
};
