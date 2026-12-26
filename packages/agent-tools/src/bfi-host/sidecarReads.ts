/**
 * What the machine store's `manifest.json` sidecars held when they were last read, so a host that
 * asks again and again (the scan of `storedTenantRowsReader`, a file store's status reads) opens,
 * parses and checks only a sidecar that changed. Opening a file is most of a scan's cost; the stat
 * that tells whether it changed is already made by the caller.
 *
 * Node only (fs).
 */
import type { Stats } from 'node:fs';
import type { ArtifactManifest } from '@builderforce/model-artifact';

/** A sidecar's manifest, or why it holds none a folder may serve. */
export type HeldManifest = { manifest: ArtifactManifest } | { problem: string };

/** One read per artifact and file version; `T` is what a read gives ({@link HeldManifest}, or its promise). */
export interface SidecarReads<T> {
    /** What artifact `id`'s sidecar, whose stat is `stat`, held; `load` reads it when it changed. A `load` that throws is not remembered. */
    read(id: string, stat: Stats, load: () => T): T;
    /** Forget what `held` was remembered for `id` (a promised read that failed). */
    forget(id: string, held: T): void;
    /** Forget every artifact not in `ids` (its folder or row is gone), so what is held never outgrows the store. */
    keepOnly(ids: Iterable<string>): void;
}

/** Which file it is: every write renames a new file into place, so any of these changes with it. */
export const sidecarStamp = ({ ino, size, mtimeMs, ctimeMs }: Stats): string => `${ino}:${size}:${mtimeMs}:${ctimeMs}`;

export function createSidecarReads<T>(): SidecarReads<T> {
    const last = new Map<string, { stamp: string; held: T }>();
    return {
        read(id, stat, load) {
            const stamp = sidecarStamp(stat);
            const known = last.get(id);
            if (known?.stamp === stamp) return known.held;
            const held = load();
            last.set(id, { stamp, held });
            return held;
        },
        forget(id, held) {
            if (last.get(id)?.held === held) last.delete(id);
        },
        keepOnly(ids) {
            const present = new Set(ids);
            for (const id of last.keys()) if (!present.has(id)) last.delete(id);
        },
    };
}
