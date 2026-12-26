/**
 * Whether a tenant artifact in the store may be served, and reading it as ONE version. Its
 * `manifest.json` stands only over a complete installation (`tenantStaging.ts` takes it away before
 * it touches a file and writes it last), so a read counts only when the same manifest is there
 * before and after it: a replacement that ran in between makes the read worthless, not mixed.
 *
 * Node only (fs).
 */
import { promises as fs, type Stats } from 'node:fs';
import * as path from 'node:path';
import { artifactLoadIdentity, cleanUpThenThrow, TENANT_MANIFEST_SIDECAR, type ArtifactManifest } from '@builderforce/model-artifact';
import { isMissing, messageOf, reportStoreProblem } from './partFile.js';
import { createSidecarReads, sidecarStamp, type HeldManifest, type SidecarReads } from './sidecarReads.js';
import { checkTenantPaths } from './tenantPaths.js';
import { manifestOfBytes, manifestStat, tenantManifestProblem } from './tenantSidecar.js';

/** What a store's status reads remember of its sidecars: two reads of one unchanged sidecar share one promise. */
export type ReadyReads = SidecarReads<Promise<HeldManifest>>;

/** The sidecar at `marker`, whose stat is `stat`, read once per version; a read failure is thrown and never remembered. */
async function readManifest(id: string, marker: string, stat: Stats, reads: ReadyReads): Promise<HeldManifest> {
    const held = reads.read(id, stat, async () => {
        const bytes = await fs.readFile(marker);
        try {
            return manifestOfBytes(id, bytes);
        } catch (e) {
            return { problem: messageOf(e) };
        }
    });
    try {
        return await held;
    } catch (e) {
        reads.forget(id, held);
        throw e;
    }
}

/**
 * Which version of the manifest is at `marker`, or undefined when it is gone. A plain `stat`: the
 * caller already refused a link there, and one put in its place since is another file.
 */
async function markerStamp(marker: string): Promise<string | undefined> {
    try {
        return sidecarStamp(await fs.stat(marker));
    } catch (e) {
        if (isMissing(e)) return undefined;
        throw e;
    }
}

/** Whether `stored` is the model the listing's manifest `expected` describes; a malformed `expected` is reported and matches nothing. */
function loadsAsExpected(id: string, stored: ArtifactManifest, expected: ArtifactManifest): boolean {
    const problem = tenantManifestProblem(id, expected);
    if (problem) {
        reportStoreProblem(`[bfi] tenant model ${id}: the listing's manifest ${problem}; unavailable`);
        return false;
    }
    return artifactLoadIdentity(stored) === artifactLoadIdentity(expected);
}

/**
 * A marker counts only if it describes this row, loads as the listing's manifest says (`expected`),
 * all its payload sizes match, and it is still there after they were checked. `reads` is the
 * caller's memory between calls.
 */
export async function tenantFilesReady(
    dir: string,
    id: string,
    files: readonly string[],
    expected?: ArtifactManifest,
    reads: ReadyReads = createSidecarReads(),
): Promise<boolean> {
    const folder = await checkTenantPaths(dir, id, files);
    const marker = path.join(folder, TENANT_MANIFEST_SIDECAR);
    try {
        const stat = await manifestStat(marker);
        if (!stat) return false;
        const held = await readManifest(id, marker, stat, reads);
        if ('problem' in held) {
            reportStoreProblem(`[bfi] tenant model ${id}: invalid manifest: ${held.problem}`);
            return false;
        }
        const stored = held.manifest;
        const entries = new Map(stored.files.map(file => [file.path, file]));
        if (entries.size !== files.length || entries.size !== stored.files.length || new Set(files).size !== files.length) return false;
        // Offline workers only have the sidecar. A connected host can also detect an outdated
        // download without rehashing gigabytes whenever the picker refreshes.
        if (expected && !loadsAsExpected(id, stored, expected)) return false;
        for (const file of files) {
            const info = await fs.lstat(path.join(folder, file));
            // The manifest's size is the only size rule: an empty file it lists as empty is complete.
            if (!info.isFile() || info.size !== entries.get(file)?.bytes) return false;
        }
        return (await markerStamp(marker)) === sidecarStamp(stat);
    } catch (e) {
        if (isMissing(e)) return false;
        throw e;
    }
}

/**
 * What `read` opened from artifact `id`, once it is certain that one installation gave all of it:
 * the manifest is the same before and after. Else what was opened is released (`release`) and the
 * model is not downloaded, as far as this read goes (`model_not_downloaded: <ref>`).
 */
export async function readOneInstall<T>(dir: string, id: string, ref: string, read: () => Promise<T>, release: (opened: T) => Promise<unknown>): Promise<T> {
    const marker = path.join(await checkTenantPaths(dir, id, []), TENANT_MANIFEST_SIDECAR);
    const before = await markerStamp(marker);
    const opened = await read();
    let after: string | undefined;
    try {
        after = await markerStamp(marker);
    } catch (e) {
        return cleanUpThenThrow(e, () => release(opened));
    }
    if (before !== undefined && after === before) return opened;
    return cleanUpThenThrow(new Error(`model_not_downloaded: ${ref}`), () => release(opened));
}
