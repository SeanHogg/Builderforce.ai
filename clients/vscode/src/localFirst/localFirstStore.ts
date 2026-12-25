/**
 * The extension host's local-first application: ONE durable store per
 * `ExtensionContext`, its device id, and the chat persistence over it.
 *
 * The pieces live along their seams:
 *   - `durableLocalFirstStore.ts` — the journal-backed store (delta commit, tail catch-up, compaction)
 *   - `localFirstMigration.ts`    — the one-time import from the v2 journal / JSON cache, orphan cleanup
 *   - `localFirstLock.ts`         — the cross-window file lock, with dead-holder reclaim
 *   - `localFirstJournalIo.ts`    — the v3 journal file over `node:fs`
 *   - `localFirstSnapshotFile.ts` — the snapshot cache's classification
 *   - brain-embedded `createLocalBrainPersistence` — chat and message rows: the SAME
 *     full Brain adapter the web runs on, so every method the webview proxies
 *     (`LOCAL_PERSISTENCE_METHODS`) exists here. A write-only twin of it
 *     (`localChatPersistence.ts`, deleted) had no `listChats`, and the panel opened on
 *     `s[i.method] is not a function`.
 *
 * This module is the only one that touches `vscode`.
 */

import * as vscode from "vscode";
import type { LocalFirstStore } from "@builderforce/local-first";
import {
  createLocalBrainPersistence,
  createLocalChatIdentity,
  createRunUsageLedger,
  type BrainPersistenceAdapter,
  type LocalChatIdentity,
  type RunUsageLedger,
} from "@seanhogg/builderforce-brain-embedded";
import { createDurableLocalFirstStore, type DurableLocalFirstStore } from "./durableLocalFirstStore";
import { chatAccountDestination, chatBindingPort, serverChatSpend, serverChatSpendCache } from "../auth/chatAccount";
import { gatewaySummaryCompletion } from "../chat/chatSummarizer";
import { pruneRailReadMarkOnDelete } from "../chatRail/refreshRail";
import { promoteSessionToLongTerm } from "../memory/longTermPromotion";
import { promoteOnConsolidationMarker } from "../memory/promoteOnConsolidation";
import { mergeLocalTicketSummaries } from "../chatRail/localTicketSummary";
import { hostLog } from "../host/hostLog";
import { messageOf } from "../shared/messageOf";
import { LOCAL_DEVICE_ID_KEY } from "./localDeviceId";
import { activePartitions, VSIX_KNOWN_PARTITIONS } from "./localFirstPartitionRegistry";
import { scheduleUsageUpkeep } from "./localFirstUsageUpkeep";

/** The durable store over this extension's global storage. */
export function createVsCodeLocalFirstStore(
  ctx: Pick<vscode.ExtensionContext, "globalStorageUri">,
  beforeWrite: Promise<void> = Promise.resolve(),
): DurableLocalFirstStore {
  return createDurableLocalFirstStore(ctx.globalStorageUri.fsPath, {
    beforeWrite,
    // Messages, usage and project-data snapshots load on demand, so the extension does not hold them at boot
    // (AE-G031, AE-G077). Which types is DATA: `localFirstPartitionRegistry.ts`.
    partitions: VSIX_KNOWN_PARTITIONS,
    activePartitions: (declared) => activePartitions(declared),
    onSlowCommit: (ms, frameBytes, stages) => hostLog(`[local-first] slow commit: ${ms} ms, ${frameBytes} byte frame [${stages}]`),
    onBackgroundError: (error) => hostLog(`[local-first] ${messageOf(error)}`),
  });
}

interface LocalApplication {
  store: LocalFirstStore;
  /** G03: the journal-backed store. The JSON snapshot is its cache (written on flush), not its state. */
  durableStore: DurableLocalFirstStore;
  /** This install's durable device id. */
  deviceId: string;
  persistence: BrainPersistenceAdapter;
  /** PRD 36: which server chat a local chat is, and the bind on sign-in. */
  identity: LocalChatIdentity;
  /** PRD 36: one row per model call a run made — the chat's spend, offline. */
  usage: RunUsageLedger;
}

const applications = new WeakMap<vscode.ExtensionContext, LocalApplication>();

export function localBrainApplication(ctx: vscode.ExtensionContext): LocalApplication {
  const existing = applications.get(ctx);
  if (existing) return existing;
  const deviceKey = LOCAL_DEVICE_ID_KEY;
  const storedDeviceId = ctx.globalState.get<string>(deviceKey);
  // G04: the id must be durable before any write stamps it. A crash between
  // minting and globalState.update used to mint a second device id on restart.
  const deviceId = storedDeviceId && storedDeviceId.length > 0 ? storedDeviceId : crypto.randomUUID();
  const devicePersisted = deviceId === storedDeviceId
    ? Promise.resolve()
    : Promise.resolve(ctx.globalState.update(deviceKey, deviceId)).then(() => undefined);
  // G03: one journal frame (a delta of the rows changed) per committed transaction. The
  // promise resolves only after that frame is fsynced. `local-first-v1.json` is a cache.
  const store = createVsCodeLocalFirstStore(ctx, devicePersisted);
  const identity = createLocalChatIdentity({ store, deviceId, port: chatBindingPort(ctx.secrets) });
  // The chat history list is read through the store as soon as the journal's state is in memory: it never waits for the open's
  // promotion, merges and folds (a 100 MB first open once left the history EMPTY for minutes).
  const historyStore: LocalFirstStore = { ...store, read: (work) => store.readWhenLoaded(work) };
  const application: LocalApplication = {
    store,
    durableStore: store,
    deviceId,
    // Deleting a chat also drops its rail read mark (`pruneRailReadMarkOnDelete`). Every chat row's
    // ticket summary is rolled up from the same tickets its rail shows (`mergeLocalTicketSummaries`).
    // A saved consolidation marker (auto fold or manual Consolidate) also promotes the session stash to long-term memory.
    persistence: promoteOnConsolidationMarker(mergeLocalTicketSummaries(pruneRailReadMarkOnDelete(createLocalBrainPersistence({
      store: historyStore,
      deliverSlides: async deck => (await import("../bfApi/slideDelivery")).deliverEditorSlides(ctx.secrets, deck),
      deviceId,
      summarizeUnavailable: vscode.l10n.t("Summarizing a chat needs a BuilderForce account. This conversation is only on this machine."),
      // "Consolidate" / "Fork" summarize through the run's own gateway route.
      summarize: gatewaySummaryCompletion(ctx.secrets),
      summarizeFailed: vscode.l10n.t("The chat could not be summarized right now. Try again in a moment."),
      accountDestination: chatAccountDestination,
      serverSpend: serverChatSpend(ctx.secrets),
      serverSpendSync: serverChatSpendCache,
      bindChat: (chatId) => identity.bind(chatId),
    }), store), historyStore), () => promoteSessionToLongTerm(vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? ""), hostLog),
    identity,
    usage: createRunUsageLedger({ store, deviceId }),
  };
  applications.set(ctx, application);
  // Usage past the retention window folds into daily aggregates, once, well after activation (AE-G077).
  scheduleUsageUpkeep(store, deviceId, hostLog);
  return application;
}
