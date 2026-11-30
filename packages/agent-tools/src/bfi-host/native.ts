/**
 * Where a host's native `bfi` engine comes from: `@seanhogg/bfi-node`, the native addon of
 * `bfi-engine`. The ONE resolver for the editor's extension host and the agent runtime: each
 * hands in the package's JS face (its own import or `require` of it) and the directories its
 * build ships the addons into, and this module picks THIS platform's tagged file and loads it.
 *
 * Node only. The face is injected, not imported: `@seanhogg/bfi-node` is a vendored, linked
 * package that no shared package may depend on.
 */

import { existsSync } from 'node:fs';
import * as path from 'node:path';

/** The JS face of `@seanhogg/bfi-node`, as a host sees it. `M` is the module `loadBfiNode` returns. */
export interface BfiNodeFace<M> {
    /** The prebuilt addon's file name for a platform / arch (`bfi_node.<platform>-<arch>.node`). */
    addonFileName(platform?: string, arch?: string): string;
    /** The engine module over the addon at `addonPath`. */
    loadBfiNode(addonPath?: string): M;
}

export interface AddonLookup {
    exists?: (file: string) => boolean;
    platform?: string;
    arch?: string;
}

/**
 * This platform's addon in one of `dirs` (first match), when the build ships one. Builds copy
 * every vendored addon under its tagged name, so only this host's own file is ever
 * considered: another platform's binary is never loaded.
 */
export function nativeAddonPath(
    dirs: string | readonly string[],
    addonFileName: BfiNodeFace<unknown>['addonFileName'],
    lookup: AddonLookup = {},
): string | undefined {
    const exists = lookup.exists ?? existsSync;
    const file = addonFileName(lookup.platform ?? process.platform, lookup.arch ?? process.arch);
    for (const dir of typeof dirs === 'string' ? [dirs] : dirs) {
        const candidate = path.join(dir, file);
        if (exists(candidate)) return candidate;
    }
    return undefined;
}

/**
 * The native engine module, or null when there is no addon or it will not load on this machine
 * (a missing system library, an unsupported CPU): `onFailure` hears why, and the caller
 * falls back (the editor to the wasm, the agent runtime to exact + lexical).
 */
export function loadNativeBfi<M>(
    face: Pick<BfiNodeFace<M>, 'loadBfiNode'>,
    addonPath: string | undefined,
    onFailure?: (error: unknown) => void,
): M | null {
    if (!addonPath) return null;
    try {
        return face.loadBfiNode(addonPath);
    } catch (error) {
        onFailure?.(error);
        return null;
    }
}
