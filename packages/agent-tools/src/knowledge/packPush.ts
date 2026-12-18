/**
 * knowledge/packPush.ts — a portable pack's INSTALL onto a project root (PRD 40 OD-2; PRD 41 A7; MEM-04): THE writer the
 * linked review uses — the replica pump — over the pack's snapshot as the "local" store, every source queued (the
 * first-sync case). The editor's "Upload Knowledge Pack" and the end-to-end acceptance tests both go through here, so the
 * pack that is tested is the pack that ships. The caller decides what a stopped pump means (the editor maps it to its
 * refusal messages); this only runs it.
 *
 * Pure over ports: no vscode, no fs.
 */

import { localSnapshotStore } from '@seanhogg/builderforce-memory/knowledge';
import type { PortableKnowledgePack } from './portablePack.js';
import { enqueueSources, type FirstSyncCounts } from './replicaFirstSync.js';
import { pumpReplica, type ReplicaClient, type ReplicaState } from './replicaPump.js';
import { createReplicaQueue, memoryReplicaPersistence } from './replicaQueue.js';

/** Transient failures in a row after which an install stops (the person is waiting: never retry forever). */
export const PACK_TRANSIENT_STREAK = 3;

/** Every source of the pack: its ref and the hash its extracted output is keyed under. */
export const packSourcesOf = (pack: PortableKnowledgePack): Array<{ ref: string; hash: string }> =>
    Object.entries(pack.snapshot.extracted).flatMap(([hash, list]) => list.map((e) => ({ ref: e.sourceRef as string, hash })));

export interface PackPushArgs {
    pack: PortableKnowledgePack;
    client: ReplicaClient;
    signal: AbortSignal;
    /** Progress in SOURCES (the pack's files): the parts of the one pack sent, scaled to them. */
    onProgress?(sourcesDone: number, sources: number): void;
    /** Injected for tests: how a wait between retries passes. */
    sleep?(ms: number, signal: AbortSignal): Promise<void>;
}

/** Pushes `pack` to its root; returns what was queued and how the pump ended (the caller judges `paused` / `failed`). */
export async function pushPortablePack(args: PackPushArgs): Promise<{ counts: FirstSyncCounts; state: ReplicaState }> {
    const { pack, client, signal } = args;
    const local = localSnapshotStore({ read: async () => JSON.stringify(pack.snapshot), write: async () => undefined });
    const queue = createReplicaQueue(memoryReplicaPersistence());
    const counts = await enqueueSources({ rootId: pack.rootId, local, queue, current: packSourcesOf(pack) });
    // One pack (in parts when large): progress is the parts sent, scaled to the pack's sources.
    const onState = (s: ReplicaState): void => {
        if (s.parts && s.parts.total > 0) args.onProgress?.(Math.floor((counts.sources * s.parts.sent) / s.parts.total), counts.sources);
    };
    const state = await pumpReplica({
        queue, local, client, signal, maxTransientStreak: PACK_TRANSIENT_STREAK, rootId: pack.rootId, onState, ...(args.sleep ? { sleep: args.sleep } : {}),
        sources: async () => packSourcesOf(pack),
    });
    if (!state.paused && state.failed.length === 0) args.onProgress?.(counts.sources, counts.sources);
    return { counts, state };
}
