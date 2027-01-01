/**
 * SYNC ON ENABLE for the editor's chats (PRD 36 §36.4; local-first G15/G24, chat slice).
 *
 * Runs whenever the `synchronize` capability is granted: it follows the inference mode —
 * ON in the connected modes (Hybrid, Specific), OFF and locked in Local only — and an
 * explicit `builderforce.platform.synchronize: false` in user settings turns it off. Work
 * runs locally first; what it wrote reaches the account at the end, when connected
 * (chat #70776: sync was off by omission, 389 events queued and never pushed). Once sync
 * is granted and the editor knows which workspace it acts as, ONE coordinator per device store
 * (`installSyncCoordinator`) is handed this device's chat history
 * (`bindChatHistoryForSync`): every offline chat, its messages and its local-model usage
 * go to the account once, as imports the server deduplicates on retry, and the sync
 * receipts write the chats' server mappings — the same binding the panel reads.
 *
 * The same pass carries the WORK the agent filed locally (`bindWorkForSync`): projects and
 * tickets are written to the device store with no API call, and go up here as one batched
 * push (the coordinator sends up to 100 events / 512 KB per request), tickets after the
 * chat they were created in, which they link to on the server.
 *
 * Triggered by a change of the policy, a write to the store that left events pending,
 * and a slow heartbeat that retries what the server held back (`dependency_pending`).
 * Single-flight: a trigger during a pass runs one more pass after it, never two at once.
 */

import * as vscode from "vscode";
import { messageOf } from "../shared/messageOf";
import {
  SCAN_STOP,
  SYNC_PASS_BIND_TYPES,
  bindWorkForSync,
  countLivePending,
  createDeviceStoreCoordinatorLease,
  createHttpSyncTransport,
  destinationKey,
  isBindRefusal,
  pushRoundFor,
  PROJECT_MEMORY_FACT_KIND,
  type EntityDestination,
  type LocalFirstTransaction,
  type LocalFirstChange,
  type SyncRateLimit,
} from "@builderforce/local-first";
import { bindChatHistoryForSync } from "@seanhogg/builderforce-brain-embedded";
import { getTenantJwt } from "../bfApi";
import { createEditorPushGate } from "../sync/editorPushPermit";
import { chatAccountDestination, invalidateServerChatSpend } from "../auth/chatAccount";
import { getBaseUrl } from "../gateway/gateway";
import { hostLog } from "../host/hostLog";
import { installSyncCoordinator } from "../sync/installSyncCoordinator";
import { BACKGROUND_BEAT_MS, editorPresenceHeaders, extensionVersionOf } from "../sync/editorPresenceHeaders";
import { drainSync } from "../sync/syncDrain";
import { messageForWorkspace } from "../sync/messageForWorkspace";
import { usageScreen } from "../sync/usageForWorkspace";
import { installedTenantModelRows } from "../models/tenantModelRows";
import { createPassScheduler, type PassOutcome } from "../sync/syncPassScheduler";
import { localBrainApplication } from "../localFirst/localFirstStore";
import { platformFetch, platformPolicy } from "../platform/platformPolicy";
import { getSelectedProject, onProjectChange } from "../project/projectState";

/** How often a granted editor retries what is still pending (and pulls receipts) — the ONE 15-minute background call, which also carries presence. */
const HEARTBEAT_MS = BACKGROUND_BEAT_MS;
/** Writes arrive in bursts (a turn's messages, its usage rows); one pass covers them. */
const DEBOUNCE_MS = 2_000;

async function pendingProjectMemory(tx: LocalFirstTransaction, account: EntityDestination): Promise<EntityDestination[]> {
  const destinations = new Map<string, EntityDestination>();
  const accountKey = destinationKey(account);
  await tx.scanPending((event) => {
    const scope = event.destination;
    if (event.deadLetter || event.entityType !== PROJECT_MEMORY_FACT_KIND || scope.kind !== "bound" || (!scope.projectId && !scope.ticketId)) return;
    if (destinationKey({ ...scope, projectId: undefined, ticketId: undefined }) === accountKey) destinations.set(destinationKey(scope), scope);
  });
  return [...destinations.values()];
}

export function installChatSync(ctx: vscode.ExtensionContext): vscode.Disposable & {
  synchronizeMemory(destination: EntityDestination): Promise<boolean>;
} {
  const local = localBrainApplication(ctx);
  const policy = platformPolicy();
  const lease = createDeviceStoreCoordinatorLease({ deviceStore: `vscode:${local.deviceId}`, now: Date.now, ttlMs: 30_000 });
  // The tenant's request budget as the server last reported it: the drain paces itself on it.
  let rateLimit: SyncRateLimit | undefined;
  const transport = createHttpSyncTransport({
    baseUrl: getBaseUrl(),
    fetch: (url, init) => platformFetch(url, init, "synchronize"),
    headers: async (): Promise<Record<string, string>> => {
      const jwt = await getTenantJwt(ctx.secrets);
      // Presence rides on the pull: the same request that syncs the chats registers this editor.
      return jwt ? { authorization: `Bearer ${jwt}`, ...editorPresenceHeaders(extensionVersionOf(ctx)) } : {};
    },
    onRateLimit: (limit) => { rateLimit = limit; },
  });
  /** The last pass stopped short of an empty queue: the next one continues its drain. */
  let continuing = false;
  /** When the drain last pulled: a continuing drain still pulls every `DRAIN_PULL_EVERY_MS`. */
  let lastPullAt: number | undefined;
  let disposed = false;
  const pushPermit = createEditorPushGate(() => getTenantJwt(ctx.secrets));

  const coordinatorForScope = () => installSyncCoordinator({
    synchronizeGranted: policy.allows("synchronize"), deviceId: local.deviceId, store: local.store, transport, policy, lease,
    // The device's own rows keep the model that served; the account is told only of models it owns.
    outgoing: { usage: usageScreen, message: messageForWorkspace },
  });

  const pass = async (): Promise<PassOutcome | void> => {
    const destination = chatAccountDestination();
    if (!destination) return;
    const installed = coordinatorForScope();
    if (!installed.installed || !installed.started) return;
    // A usage row names its model once: read which models are this workspace's first (cached; a failed read is reported there,
    // and a row it leaves undecided is held).
    await installedTenantModelRows()?.refresh().catch((error: unknown) => hostLog(`[chat sync] tenant models unreadable: ${messageOf(error)}`));
    // What the signed-in role may push; the pull runs whatever it is.
    const permit = await pushPermit();
    const allowed = pushRoundFor(permit.scope, destination);
    // Chats first: a ticket's import waits on the import of the chat it was created in.
    // A role that may not push them leaves them unbound, on this device.
    if (permit.scope === "all") {
      await bindChatHistoryForSync(local.store, local.deviceId, destination);
      await bindWorkForSync(local.store, local.deviceId, destination);
    }
    // One synchronize pushes one batch; drain while there is work and budget (`syncDrain.ts`).
    let drained: Awaited<ReturnType<typeof drainSync>>;
    try {
      drained = await drainSync({
        round: ({ pull }) => installed.coordinator.synchronize(destination, { pull, ...allowed }),
        pending: () => local.store.read((tx) => countLivePending(tx, destination)),
        rateLimit: () => rateLimit,
        cancelled: () => disposed,
      }, { pullFirst: !continuing, ...(continuing && lastPullAt !== undefined ? { lastPullAt } : {}) });
    } catch (error) {
      if (!isBindRefusal(error)) throw error;
      // The membership grants less than the token says: step down and run again at once, which still pulls.
      permit.refused();
      hostLog(`[chat sync] push refused for this role: ${messageOf(error)}`);
      return { resumeAt: Date.now() };
    }
    lastPullAt = drained.lastPullAt;
    // Work left (the pass's time ran out, or the shared request bucket is at its reserve):
    // the next pass follows as soon as allowed, not at the 5-minute heartbeat — and continues
    // this drain rather than starting one (no second pull).
    continuing = drained.more;
    // A receipt moved usage onto the platform: re-read its figure rather than serve the
    // cached one, which the device's own estimate no longer covers for those rows.
    invalidateServerChatSpend();
    if (drained.more) return { resumeAt: Date.now() + (drained.resumeAfterMs ?? 0) };

    const pendingScopes = await local.store.read((tx) => pendingProjectMemory(tx, destination));
    const project = getSelectedProject();
    if (project && destination.kind === "bound" && !pendingScopes.some((scope) => scope.kind === "bound" && scope.projectId === String(project.id))) {
      pendingScopes.push({ ...destination, projectId: String(project.id) });
    }
    for (const scope of pendingScopes) {
      const active = chatAccountDestination();
      if (disposed || !active || destinationKey(active) !== destinationKey(destination)) break;
      try {
        await installed.coordinator.synchronize(scope, pushRoundFor(permit.scope, scope));
      } catch (error) {
        hostLog(`[project memory sync] pass failed: ${messageOf(error)}`);
      }
    }
    return undefined;
  };

  // Single-flight, debounced, and never before a deferred pass's `resumeAt` (`syncPassScheduler.ts`).
  const scheduler = createPassScheduler({
    pass,
    enabled: () => policy.allows("synchronize") === true,
    debounceMs: DEBOUNCE_MS,
    onError: (error) => hostLog(`[chat sync] pass failed: ${messageOf(error)}`),
  });
  const schedule = scheduler.schedule;

  // A write that left nothing to send (a pull's cursor, a receipt) triggers nothing — so
  // the sync's own writes cannot loop it. Unbound rows count only for the sync slice (chats
  // and the work beside them): the pass moves those, while other offline records wait for
  // their own binding. The commit's
  // change hint says whether the pending queue moved at all (an unknown change counts as
  // yes); only then is the queue scanned — without cloning an event.
  //
  // During a pass, bound events are the running drain's to send, so only UNBOUND sync-slice
  // work counts: a ticket filed mid-pass is past this pass's bind, so it asks for one more
  // pass (`again`) instead of waiting for the heartbeat.
  const onStoreChange = (change?: LocalFirstChange): void => {
    if (policy.allows("synchronize") !== true) return;
    if (change && !change.events) return;
    const destination = chatAccountDestination();
    if (!destination) return;
    const duringPass = scheduler.running();
    void pushPermit().then(({ scope }) => {
      // A write this role may not push starts no pass; the heartbeat still pulls.
      const { push, only } = pushRoundFor(scope, destination);
      if (push === false) return false;
      return local.store.read(async (tx) => {
      let pending = false;
      if (!duringPass) {
        await tx.scanPending((event) => { if (!event.deadLetter && only?.(event) !== false) { pending = true; return SCAN_STOP; } }, destination);
      }
      if (!pending && scope === "all") {
        await tx.scanPending((event) => { if (!event.deadLetter && SYNC_PASS_BIND_TYPES.has(event.entityType)) { pending = true; return SCAN_STOP; } }, { kind: "unbound" });
      }
      if (!pending && scope === "all") pending = (await pendingProjectMemory(tx, destination)).length > 0;
      return pending;
      });
    })
      .then((pending) => {
        if (!pending) return;
        // During a pass this asks for one more after it; otherwise a debounced pass.
        if (scheduler.running()) void scheduler.run();
        else schedule();
      })
      .catch((error: unknown) => hostLog(`[chat sync] pending check failed: ${messageOf(error)}`));
  };

  const offStore = local.store.subscribe(onStoreChange);
  const offPolicy = policy.subscribe(() => schedule());
  const projectChanges = onProjectChange(schedule);
  const heartbeat = setInterval(schedule, HEARTBEAT_MS);
  schedule();

  return {
    async synchronizeMemory(destination) {
      if (disposed || destination.kind !== "bound" || (scheduler.resumeAt() ?? 0) > Date.now()) return false;
      const account = chatAccountDestination();
      if (!account || destinationKey({ ...destination, projectId: undefined, ticketId: undefined }) !== destinationKey(account)) return false;
      const installed = coordinatorForScope();
      if (!installed.installed || !installed.started) return false;
      try {
        const authorization = await getTenantJwt(ctx.secrets);
        if (!authorization) return false;
        const result = await installed.coordinator.synchronize(destination, { push: false });
        return result !== undefined && authorization === await getTenantJwt(ctx.secrets);
      } catch (error) {
        hostLog(`[memory sync] scoped read failed: ${messageOf(error)}`);
        return false;
      }
    },
    dispose() {
      disposed = true;
      offStore();
      offPolicy();
      projectChanges.dispose();
      clearInterval(heartbeat);
      scheduler.dispose();
    },
  };
}
