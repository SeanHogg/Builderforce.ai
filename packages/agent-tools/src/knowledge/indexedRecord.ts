/**
 * knowledge/indexedRecord.ts — the HOST's record of which analysis identity its derived work (the knowledge index and the systems
 * record) last finished under (AE-G077 Phase 3).
 *
 * Memory stamps its analysis identity when the run's outputs are durable, which is BEFORE the host feeds its index. A host that dies
 * between the two must not skip the index on the next, reused review: so the host keeps its own record, written ONLY after
 * `indexReviewed` and `recordSystems` succeeded, and a reused review re-does that work whenever the record is not the review's identity.
 * The record lives in the root's manifest, so it survives a restart and needs no git.
 */

import type { IngestManifest } from '@seanhogg/builderforce-memory/ingest';

/** Manifest entry holding the identity the host's index and systems record were last built under (one entry: id 'indexed', hash the identity). */
export const indexedManifestKey = (rootId: string): string => `knowledge:${rootId}:indexed`;
const INDEXED_ID = 'indexed';

/** The identity the host last finished indexing under, or undefined. */
export async function readIndexedIdentity(manifest: IngestManifest, rootId: string): Promise<string | undefined> {
    return (await manifest.get(indexedManifestKey(rootId)))?.find((e) => e.id === INDEXED_ID)?.hash;
}

/** Records (or, with `undefined`, clears) the identity the host's derived work finished under. */
export async function saveIndexedIdentity(manifest: IngestManifest, rootId: string, identity: string | undefined): Promise<void> {
    await manifest.set(indexedManifestKey(rootId), identity ? [{ id: INDEXED_ID, hash: identity }] : []);
}

/** Whether a reused analysis still owes the host its index / systems work: the record is not the identity the review stamped. */
export async function hostWorkOwed(manifest: IngestManifest, rootId: string, identity: string | undefined): Promise<boolean> {
    return !identity || (await readIndexedIdentity(manifest, rootId)) !== identity;
}
