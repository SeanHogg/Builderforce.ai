/**
 * The locks two apps on one index file take (OWN-G035), each beside it: `save` around the check of the file and its rename,
 * `rebuild` for as long as an app embeds the index's cards. The lock itself is the replica pump's (`../replicaLock.ts`): made
 * by the platform's exclusive create, refreshed while held, and free to take two minutes after its holder died.
 *
 * A host that cannot create a file exclusively has no lock and works without one. Nor does an app from before these locks
 * take them: the check of the file ({@link PersistedIndexStore.save}) then still catches all but a write between check and rename.
 */

import { acquireReplicaLock, type ReplicaLock, type ReplicaLockFiles } from '../replicaLock.js';
import type { KnowledgeIndexFiles } from './contract.js';
import { baseOf, dirOf, writeIndexAtomic } from './persistence.js';

/** Longest a save waits for another app's. */
export const SAVE_LOCK_WAIT_MS = 5_000;
const POLL_MS = 100;

export type IndexLockPurpose = 'save' | 'rebuild';

/** Whether this host can lock at all. */
export const canLock = (files: KnowledgeIndexFiles): boolean => files.createExclusive !== undefined;

/** The index's files as the lock's: names in the index's own folder, text. */
function lockFiles(files: KnowledgeIndexFiles, dir: string): ReplicaLockFiles {
    const at = (name: string): string => `${dir}/${name}`;
    return {
        async read(name) {
            const bytes = await files.read(at(name));
            return bytes?.byteLength ? new TextDecoder().decode(bytes) : undefined;
        },
        // Whole or not at all: a reader must not take a half-written stamp for a free lock.
        write: (name, text) => writeIndexAtomic(files, at(name), new TextEncoder().encode(text), crypto.randomUUID()),
        rename: (from, to) => files.rename(at(from), at(to)),
        createExclusive: (name, text) => files.createExclusive!(at(name), text),
        ...(files.remove ? { remove: (name: string) => files.remove!(at(name)) } : {}),
    };
}

/** The lock, or undefined: another app holds it, or this host {@link canLock} not. */
export async function tryIndexLock(files: KnowledgeIndexFiles, path: string, purpose: IndexLockPurpose): Promise<ReplicaLock | undefined> {
    if (!canLock(files)) return undefined;
    const dir = dirOf(path);
    await files.mkdir(dir);
    return acquireReplicaLock(lockFiles(files, dir), `${baseOf(path)}.${purpose}`);
}

/**
 * `work` under the `save` lock of the index at `path`, once no other app holds it. `assertHeld` throws when this app stalled
 * so long that another may have taken the lock since: to be asked right before the rename.
 */
export async function withSaveLock<T>(files: KnowledgeIndexFiles, path: string, work: (assertHeld: () => void) => Promise<T>): Promise<T> {
    if (!canLock(files)) return work(() => {});
    const until = Date.now() + SAVE_LOCK_WAIT_MS;
    let lock = await tryIndexLock(files, path, 'save');
    while (!lock) {
        if (Date.now() >= until) throw new Error(`knowledge index: another app holds the lock on ${path}; the index is not saved now`);
        await new Promise((resolve) => setTimeout(resolve, POLL_MS));
        lock = await tryIndexLock(files, path, 'save');
    }
    const held = lock;
    try {
        return await work(() => {
            if (held.isFresh && !held.isFresh()) throw new Error(`knowledge index: the lock on ${path} was held too long; the index is not saved now`);
        });
    } finally {
        await held.release();
    }
}
