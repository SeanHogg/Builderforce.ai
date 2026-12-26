/**
 * A tenant download's STAGING: every fetched file is verified into `tenant/<id>/.staged/` first, so
 * an installation already in the folder stays whole, and served, until all of its replacement is
 * verified. {@link TenantStaging.publish} then swaps the files in, in this order:
 *
 *  1. the old `manifest.json` is moved aside: from here every reader (this store, `bfi`) sees an
 *     incomplete artifact;
 *  2. each staged file is renamed over its place;
 *  3. the new `manifest.json` is written LAST.
 *
 * A crash or a failure between the steps therefore leaves no completion marker, never one over a
 * mix of two versions; the next download verifies what is there and fetches only what is not. A
 * swap refused before any file moved (an engine holds the weights open on Windows) puts the old
 * manifest back: that installation was not touched. Files are renamed one by one because Windows
 * refuses to rename a folder while any file in it is open.
 *
 * The staging sits INSIDE the artifact's folder: on its volume, checked by the same path rule, and
 * removed with it. Readers open only what `manifest.json` lists, so they never see it. A staged
 * file is named by its path and digest, so it is resumed by a later download of the same version
 * only, and nothing without such a name is ever deleted here.
 *
 * Two PROCESSES may install one id at once with no lock between them. That is safe on one assumption:
 * an artifact id is a random UUID, and its file list (paths, sizes, digests) never changes once the
 * API has registered it (`api/src/application/modelArtifacts/artifactIntake.ts`; the repository has
 * no update). Two "versions" of one id then differ only in fields such as the base or the
 * architecture, and both processes move the same bytes to the same names. If a registered file list
 * ever becomes mutable, this needs a cross-process lock per artifact.
 *
 * Node only (fs, crypto).
 */
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { cleanUpThenThrow, expectedArtifactDigest, fileDigestAlg, TENANT_MANIFEST_SIDECAR, type ArtifactFile, type ArtifactManifest } from '@builderforce/model-artifact';
import { fileMatches } from './fileDigest.js';
import { isMissing, messageOf, renameOverTarget, renameWithRetry, reportStoreProblem, sweepOrphanParts, type ListedPartFolders, type RenameRetry } from './partFile.js';
import { checkTenantPaths, lstatOrMissing } from './tenantPaths.js';
import { writeTenantManifest } from './tenantSidecar.js';

const STAGING = '.staged';
/** The old manifest while the files are swapped. Not `manifest.json`: nothing may read it as a marker. */
const PREVIOUS_MARKER = 'previous.staged';
/** What this module writes in the staging folder: a staged file (or the old marker), or a part file of one. */
const OWN_NAME = /^((?:[0-9a-f]{64}|previous)\.staged)(?:\.part-\d+-[0-9a-f]+)?$/;

/** Where one file of a download is verified before the swap. */
export interface StagedFile {
    /** Absolute path of the staged copy. */
    readonly path: string;
    /** Rejects when {@link path} is not safe to write. */
    check(): Promise<unknown>;
    /** The verified bytes are at {@link path}: the swap moves them into place. */
    landed(): void;
}

export interface TenantStaging {
    /** One per manifest entry given to {@link openTenantStaging}, in its order. */
    readonly files: readonly StagedFile[];
    /** Swap the landed files in and write the manifest; with none landed, only the manifest is replaced (one atomic rename). */
    publish(): Promise<void>;
    /** Drop the staging folder when nothing is left in it to resume. Never throws. */
    close(): Promise<void>;
}

/** The staging folder's name: one no file of the artifact is under, so a payload is never taken for a staged file. */
function stagingName(entries: readonly ArtifactFile[]): string {
    let name = STAGING;
    while (entries.some((entry) => entry.path.toLowerCase().startsWith(name))) name += '_';
    return name;
}

const stagedName = (entry: ArtifactFile): string =>
    `${createHash('sha256').update(JSON.stringify([entry.path, fileDigestAlg(entry), entry.sha256])).digest('hex')}.staged`;

/** Delete the staged files not in `keep`, and the parts of writers that are gone. */
async function sweepStaging(folder: string, keep: ReadonlySet<string>): Promise<void> {
    if (!(await lstatOrMissing(folder))) return;
    const listed: ListedPartFolders = new Map();
    const names = new Set((await fs.readdir(folder)).flatMap((name) => OWN_NAME.exec(name)?.[1] ?? []));
    for (const name of names) {
        const file = path.join(folder, name);
        await sweepOrphanParts(file, { listed });
        if (!keep.has(name)) await fs.rm(file, { force: true });
    }
}

/** Open the staging of `manifest`'s download into the store `dir`: what an earlier, unfinished download of this version verified is kept. */
export async function openTenantStaging(dir: string, manifest: ArtifactManifest, entries: readonly ArtifactFile[], retry: RenameRetry = {}): Promise<TenantStaging> {
    const root = stagingName(entries);
    const folder = await checkTenantPaths(dir, manifest.id, [root]);
    const staging = path.join(folder, root);
    const names = entries.map(stagedName);
    await sweepStaging(staging, new Set(names));

    const landed = new Set<number>();
    const files = names.map((name, i): StagedFile => ({
        path: path.join(staging, name),
        check: () => checkTenantPaths(dir, manifest.id, [`${root}/${name}`]),
        landed: () => void landed.add(i),
    }));
    const marker = path.join(folder, TENANT_MANIFEST_SIDECAR);
    const previous = path.join(staging, PREVIOUS_MARKER);

    /** Take the marker away; whether there is one to put back. A link is only deleted, and what is no file never was a marker. */
    const withdrawMarker = async (): Promise<boolean> => {
        const stat = await lstatOrMissing(marker);
        if (stat?.isSymbolicLink()) await fs.unlink(marker);
        if (!stat?.isFile()) return false;
        await renameWithRetry(marker, previous, retry);
        return true;
    };

    const moveIntoPlace = async (i: number): Promise<void> => {
        const entry = entries[i]!;
        const target = path.join(await checkTenantPaths(dir, manifest.id, [entry.path]), entry.path);
        await fs.mkdir(path.dirname(target), { recursive: true });
        const isThere = async () => (await fileMatches(target, expectedArtifactDigest(entry))) === 'match';
        try {
            await renameOverTarget(files[i]!.path, target, isThere, retry);
        } catch (e) {
            // Another process that downloaded this same version may have moved the staged file itself.
            if (!isMissing(e) || !(await isThere())) throw e;
        }
    };

    return {
        files,
        async publish() {
            if (landed.size > 0) {
                const withdrawn = await withdrawMarker();
                let moved = 0;
                try {
                    for (const i of landed) {
                        await moveIntoPlace(i);
                        moved++;
                    }
                } catch (e) {
                    if (!withdrawn || moved > 0) throw e;
                    return cleanUpThenThrow(e, () => renameWithRetry(previous, marker, retry), (problem) =>
                        reportStoreProblem(`[bfi] tenant model ${manifest.id}: its previous manifest was not put back: ${messageOf(problem)}`),
                    );
                }
            }
            await writeTenantManifest(dir, manifest, retry);
            // The artifact is complete: a leftover that cannot be deleted is reported, not a failed download.
            await sweepStaging(staging, new Set()).catch((e: unknown) => reportStoreProblem(`[bfi] tenant model ${manifest.id}: staged files not deleted: ${messageOf(e)}`));
        },
        async close() {
            try {
                await fs.rmdir(staging);
            } catch (e) {
                const { code } = e as NodeJS.ErrnoException;
                // Not empty: verified files to resume, or files that are not ours.
                if (!isMissing(e) && code !== 'ENOTEMPTY' && code !== 'EEXIST') reportStoreProblem(`[bfi] tenant model ${manifest.id}: staging folder not deleted: ${messageOf(e)}`);
            }
        },
    };
}
