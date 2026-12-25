/**
 * Where a tenant artifact sits in the store, and the ONE rule that keeps every read, write and
 * removal inside it.
 *
 * The `tenant` root MAY itself be a link (a person moved their models to another drive), as bfi's
 * reader allows: it is resolved once per operation, and every rule applies to what lies BELOW it.
 * An artifact folder, or anything inside one, is never a link: ids and file paths are safe
 * segments, so with no link below the resolved root nothing can leave it.
 *
 * Node only (fs).
 */
import { promises as fs, lstatSync, realpathSync, type Stats } from 'node:fs';
import * as path from 'node:path';
import { isSafeArtifactPath } from '@builderforce/model-artifact';
import { isSafeArtifactId } from '@seanhogg/builderforce-local-inference';
import { isMissing } from './partFile.js';

const TENANT_ROOT = 'tenant';

/** A tenant artifact's folder in the store: `tenant/<artifactId>/` (bfi lists it recursively). */
export function tenantDir(dir: string, artifactId: string): string {
    return path.join(dir, TENANT_ROOT, artifactId);
}

/**
 * The refusal of a tenant path that is unsafe to follow. Its own type, so a status read can answer
 * `absent` for exactly this and still surface every I/O failure.
 */
export class TenantPathError extends Error {
    constructor(reason: string) {
        super(`tenant_path_invalid: ${reason}`);
        this.name = 'TenantPathError';
    }
}

/** `target` itself, a link not followed; undefined when nothing is there. Any other failure is thrown. */
export async function lstatOrMissing(target: string): Promise<Stats | undefined> {
    try {
        return await fs.lstat(target);
    } catch (e) {
        if (isMissing(e)) return undefined;
        throw e;
    }
}

/** A root link that leads nowhere (its drive is not connected) is refused, never read as an empty store. */
const refuseLostRoot = (e: unknown): never => {
    throw isMissing(e) ? new TenantPathError('the tenant folder links to a folder that is not there') : e;
};

/** The store's `tenant` root, resolved when it is itself a link. */
export async function tenantRoot(dir: string): Promise<string> {
    const root = path.join(dir, TENANT_ROOT);
    return (await lstatOrMissing(root))?.isSymbolicLink() ? fs.realpath(root).catch(refuseLostRoot) : root;
}

/** {@link tenantRoot} for the synchronous store scan. */
export function tenantRootSync(dir: string): string {
    const root = path.join(dir, TENANT_ROOT);
    if (!lstatSync(root, { throwIfNoEntry: false })?.isSymbolicLink()) return root;
    try {
        return realpathSync(root);
    } catch (e) {
        return refuseLostRoot(e);
    }
}

/**
 * Check the existing components of artifact `id`'s folder and of its `files` before a read, write or
 * removal, and return the folder below the resolved root. The manifest is not checked here: a
 * removal deletes a linked one without following it, a download replaces it
 * (`writeTenantManifest`), and a read refuses it (`tenantFilesReady`).
 */
export async function checkTenantPaths(dir: string, id: string, files: readonly string[]): Promise<string> {
    if (!isSafeArtifactId(id)) throw new TenantPathError('invalid artifact id');
    if (!files.every(isSafeArtifactPath)) throw new TenantPathError('invalid file path');
    const folder = path.join(await tenantRoot(dir), id);
    const paths = new Set([folder]);
    for (const file of files) {
        let current = folder;
        for (const segment of file.split('/')) {
            current = path.join(current, segment);
            paths.add(current);
        }
    }
    for (const target of paths) {
        if ((await lstatOrMissing(target))?.isSymbolicLink()) throw new TenantPathError('symlink in tenant store');
    }
    return folder;
}

/**
 * The name a case-insensitive filesystem that drops trailing dots and spaces (Windows, macOS) may
 * give `file`. Upper then lower case, so characters that differ only in one direction
 * (`ſ`/`s`, `ς`/`σ`) fold together too.
 */
const foldedPath = (file: string): string =>
    file
        .split('/')
        .map((segment) => segment.replace(/[. ]+$/, ''))
        .join('/')
        .toUpperCase()
        .toLowerCase();

/** The first two of `files` that name ONE file on some platform, or undefined. The rule is the same on every platform. */
export function collidingPaths(files: readonly string[]): readonly [string, string] | undefined {
    const seen = new Map<string, string>();
    for (const file of files) {
        const folded = foldedPath(file);
        const first = seen.get(folded);
        if (first !== undefined) return [first, file];
        seen.set(folded, file);
    }
    return undefined;
}
