/**
 * The owner bookkeeping behind the child run host: per owner key, its Agent Flow state (the writers counted, the notices told),
 * the writer claims made in it, which owners have ended, are being woken, and which chat tree they live in — and when all of it goes.
 *
 * Kept apart from `childRunHost.ts` so that file stays the derivation of a child run and this one the lifecycle of what its owners keep.
 */

import { createOwnerFlowState, hasQueuedRunSteering, servedModelsOf, stopRun, type OwnerFlowState, type WriterHandle } from "@seanhogg/builderforce-brain-embedded";
import { messageOf } from "../shared/messageOf";
import type { ChildRuns } from "./childRuns";
import type { ChildOwner } from "./childRunContract";
import { noteChildFailure } from "./childDataFile";

export interface OwnerLifecycleDeps {
  registry: ChildRuns;
  stopDescendant(key: number): void;
  /** The model an owner's run was last started with. */
  ownerModelOf(ownerKey: number): string | undefined;
  /** Whether a run key is being set up, running or unwinding in the host. */
  isBusy(key: number): boolean;
  /** A reviewer child was pinned to the model that made the change. */
  sameModelReview?(model: string): void;
}

export function createOwnerLifecycle(deps: OwnerLifecycleDeps) {
  /** Per owner key: its writers still counted and the notices told (`createOwnerFlowState`); kept across the owner's wake turns, dropped by `release`. */
  const flowStates = new Map<number, OwnerFlowState<number>>();
  /** The flow state each claim (`claimWriter`) was made in: a claim that outlives its state (released by a Stop or close) is stale. */
  const claimStates = new WeakMap<WriterHandle<number>, OwnerFlowState<number>>();
  /** Owners whose latest run has ended: their state is dropped once nothing can need it (`retire`). */
  const endedOwners = new Set<number>();
  /** Owners a child's report is waking right now: the new run has not claimed the key yet. */
  const waking = new Set<number>();
  /** The chat tree each owner with flow state lives in, so closing a chat releases every owner in it (`chatClosed`). */
  const ownerRoots = new Map<number, number>();
  /** Per child: the abort Stop triggers (it ends a reviewer's wait for the writers), and whose child it is. */
  const startAborts = new Map<number, { abort: AbortController; ownerKey: number }>();

  const flowStateOf = (ownerKey: number): OwnerFlowState<number> => {
    const known = flowStates.get(ownerKey);
    if (known) return known;
    const created = createOwnerFlowState<number>({
      ownerRequested: () => deps.ownerModelOf(ownerKey),
      ownerServed: () => servedModelsOf(ownerKey),
      servedBy: (key) => servedModelsOf(key),
      notifySameModel: (model) => deps.sameModelReview?.(model),
      report: (what, error) => noteChildFailure(ownerKey, "run.child_flow_models", new Error(`${what}: ${messageOf(error)}`)),
    });
    flowStates.set(ownerKey, created);
    return created;
  };
  /** Drop an owner's flow state now: its writers, the notices told, its pending start aborts. */
  const release = (ownerKey: number): void => {
    flowStates.get(ownerKey)?.dispose();
    flowStates.delete(ownerKey);
    endedOwners.delete(ownerKey);
    waking.delete(ownerKey);
    ownerRoots.delete(ownerKey);
  };
  /**
   * Drop an owner's flow state once its run has ended AND nothing can wake it with the change in hand: no live child, no report
   * waiting in its inbox, no wake starting. A wake turn then still excludes the writers' models, and the same-model notice stays once per flow.
   */
  const retire = (ownerKey: number): void => {
    if (!endedOwners.has(ownerKey) || waking.has(ownerKey) || deps.isBusy(ownerKey)) return;
    if (deps.registry.liveOf(ownerKey).length || hasQueuedRunSteering(ownerKey)) return;
    release(ownerKey);
  };
  /**
   * Stop EVERY run below `owner`: the start waits it owns, each live child (marked stop-requested, so it reports "stopped" and its
   * late report never wakes anyone) and, recursively, each child's own children. The ONE tree stop a person's Stop and a closed chat
   * share; a local-agent child is a run key like any other, so `stopRun` aborts its engine turn and its ACP session is cancelled.
   */
  const stopTree = (owner: number, seen = new Set<number>()): void => {
    if (seen.has(owner)) return;
    seen.add(owner);
    for (const entry of startAborts.values()) if (entry.ownerKey === owner) entry.abort.abort();
    for (const child of deps.registry.liveOf(owner)) {
      deps.registry.requestStop(child.key);
      deps.stopDescendant(child.key);
      stopTree(child.key, seen);
    }
  };
  /** Every owner with flow state in the chat tree `rootChatId`. */
  const ownersOfChat = (rootChatId: number): Set<number> => {
    const owners = new Set([...ownerRoots].filter(([, root]) => root === rootChatId).map(([owner]) => owner));
    if (flowStates.has(rootChatId)) owners.add(rootChatId);
    return owners;
  };

  return {
    flowStateOf,
    retire,

    /** Record the chat tree an owner lives in. */
    registerOwner(owner: ChildOwner): void {
      ownerRoots.set(owner.key, owner.rootChatId);
    },

    /** A claim made in a flow state a Stop or close has since discarded is stale: it is settled and ignored (undefined), else returned as is. */
    liveClaim(flow: OwnerFlowState<number>, claim: WriterHandle<number> | undefined): WriterHandle<number> | undefined {
      const stale = claim !== undefined && claimStates.has(claim) && claimStates.get(claim) !== flow;
      if (stale) claim.done();
      return stale ? undefined : claim;
    },

    claimWriter(owner: ChildOwner, order?: number): WriterHandle<number> {
      ownerRoots.set(owner.key, owner.rootChatId);
      const state = flowStateOf(owner.key);
      const claim = state.beginWriter(undefined, order);
      claimStates.set(claim, state);
      return claim;
    },

    /** The abort that ends this child's wait for the writers; cleared by `clearStartAbort`. */
    trackStartAbort(key: number, ownerKey: number): AbortController {
      const abort = new AbortController();
      startAborts.set(key, { abort, ownerKey });
      return abort;
    },
    clearStartAbort(key: number): void {
      startAborts.delete(key);
    },

    /** The owner is being woken: its flow state outlives the gap before the new run claims the key. */
    wakeStarted(ownerKey: number): void {
      waking.add(ownerKey);
    },
    wakeEnded(ownerKey: number): void {
      waking.delete(ownerKey);
      retire(ownerKey);
    },

    ownerEnded(ownerKey: number): void {
      // The owner's run ended, but its children may still be working and their reports will wake it on a NEW run of the same key:
      // the writers stay until it is idle with nothing live and nothing unreported (`retire`).
      endedOwners.add(ownerKey);
      retire(ownerKey);
    },

    chatClosed(rootChatId: number): void {
      // The chat is deleted or archived: nothing will wake its owners, so its runs stop and what the owners kept goes now, live children or not.
      for (const owner of ownersOfChat(rootChatId)) {
        stopTree(owner);
        stopRun(owner);
        release(owner);
      }
    },

    chatDisposed(rootChatId: number): void {
      // The session content went away but its run may be live: only mark the owners ended; `retire` defers while any is busy, has
      // live children or queued reports, and the run's own end completes it. Pending reviewer waits and writers are untouched.
      for (const owner of ownersOfChat(rootChatId)) {
        endedOwners.add(owner);
        retire(owner);
      }
    },

    /**
     * A Stop of `key`: abort the start wait it is, and stop its whole tree — the sub-agents it started keep no work going after the
     * person's Stop (they used to: only their pending starts were aborted, so a running child went on and its report woke the owner).
     */
    stopped(key: number): void {
      startAborts.get(key)?.abort.abort();
      stopTree(key);
    },
    /** After the Stop: a Stop ends this owner's turn, so with no child alive and nothing queued its state is retired now. */
    retireStopped(key: number): void {
      if (flowStates.has(key)) {
        endedOwners.add(key);
        retire(key);
      }
    },

    dispose(): void {
      for (const entry of startAborts.values()) entry.abort.abort();
      startAborts.clear();
      for (const state of flowStates.values()) state.dispose();
      flowStates.clear();
      endedOwners.clear();
      ownerRoots.clear();
      waking.clear();
    },
  };
}

export type OwnerLifecycle = ReturnType<typeof createOwnerLifecycle>;
