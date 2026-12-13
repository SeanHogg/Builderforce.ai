/**
 * knowledge/fsDirectorySource.ts — ONE `DirectorySource` over a filesystem port, for every
 * host that reviews a folder on a real disk (VS Code's `vscode.workspace.fs`, the on-prem
 * container fs) — PRD 38 §4.7.
 *
 *   list   — a walk of the folder, every file with the SHA-256 of its bytes (the content
 *            hash the extracted cache and the platform share). The stat manifest
 *            (memory's `statManifest.ts`, PRD 41 B2) is loaded once and saved once per walk: a file whose
 *            (size, mtimeNs, fileId) is unchanged, and is not racy, is not read; on a Node host
 *            git's clean blob ids reuse a hash across a checkout. No cap on the file count;
 *   read   — the file as text (memory's binary check and size cap decide what is used);
 *   watch  — the port's watcher, reporting root-relative paths of listed files only.
 *
 * The walk is `knowledgeWalk.ts`, the ONE walker every host uses (this source hashes what it yields; the browser's
 * File System Access source walks with it too). Install and build trees, VCS stores, `.worktrees/`, `*.local/`,
 * vendored `_*_src/` and nested git checkouts ({@link WORKSPACE_SKIP_DIRS}, the ONE list every host walks by — the
 * browser's upload sources test paths with {@link isSkippedPath}) are never walked. Inside
 * `.builderforce/` only the review's own inputs are listed (the ignore file, the layer
 * override) — snapshots and indexes are never sources. `.gitignore` /
 * `.builderforce/ignore` rules are applied by `planReview`. Pure: no `fs`, no `crypto`.
 */

import { CONTENT_HASH_RULE, contentHash, mediaTypeOfPath, memoryHashCache, msToNs, type DirectorySource, type GitHints, type HashCache, type ListingGap, type ListingReport } from '@seanhogg/builderforce-memory/knowledge';
import type { SourceDocument } from '@seanhogg/builderforce-memory/ingest';
import { isDependencyOrBuildPath, WORKSPACE_SKIP_DIRS, type SkippedFolder, toPosixPath, toRepoKey } from '@builderforce/code/walk';
import { isBuilderforceState, listsFile, newWalkState, walkKnowledgeTree } from './knowledgeWalk.js';
import { slashPath } from './rootRelative.js';
import { StatWalk } from './statWalk.js';

/** Root-relative, forward slashes, no leading `./` or `/`, no trailing slash. */
export function normalizePath(path: string): string {
    return toRepoKey(path);
}

/** Whether a root-relative path sits under a skipped directory (a trailing `/` names a directory). */
export function isSkippedPath(
    path: string,
    skipDirs: ReadonlySet<string> = WORKSPACE_SKIP_DIRS,
    /** Nested checkouts a walk found (see `skippedFolders()`): everything under one is skipped too. */
    nestedCheckouts?: ReadonlySet<string>,
): boolean {
    if (isDependencyOrBuildPath(toPosixPath(path), undefined, skipDirs)) return true;
    const dirs = toPosixPath(path).split('/').slice(0, -1);
    return !!nestedCheckouts && dirs.some((_, i) => nestedCheckouts.has(dirs.slice(0, i + 1).join('/')));
}

/** The document memory reads for one text file of a root. */
export function textDocument(rootId: string, path: string, text: string): SourceDocument {
    return { id: path, tenantId: rootId, title: path, content: { kind: 'text', text, mediaType: mediaTypeOfPath(path) } };
}

/** What the source needs of a filesystem. Paths are absolute, `/`-separated. */
export interface KnowledgeFs {
    readDirectory(path: string): Promise<Array<[name: string, kind: 'file' | 'dir']>>;
    /**
     * `mtime` in ms. A Node host also gives `mtimeNs` and `fileId` (`fs.stat(path, { bigint: true })`: `mtimeNs`, `ino`), which
     * the stat prefilter compares losslessly; without them it compares the ms mtime.
     */
    stat(path: string): Promise<{ mtime: number; size: number; mtimeNs?: bigint; fileId?: bigint }>;
    readFile(path: string): Promise<Uint8Array>;
    /** Changed absolute paths under `base`; returns the unsubscribe. */
    watch?(base: string, cb: (paths: string[]) => void): () => void;
}

/**
 * The file count of the L3 analyzer scope (PRD 41 B2 "Large roots"): an analysis over more files is marked `truncated`
 * (`workspaceAnalysis.ts`). The plan itself lists every file: its stat prefilter makes a large root cheap to walk.
 */
export const MAX_LISTED_FILES = 20_000;
/** Files of one folder stat'ed and hashed at once. */
const HASH_CONCURRENCY = 16;
/** The default content hash and the rule it follows: they change TOGETHER. Memory's ONE `contentHash` (EOL-normalized, PRD 41 §B2); raw sha256 is `raw`. */
export const DEFAULT_HASH: (bytes: Uint8Array) => string = contentHash;
export const DEFAULT_HASH_RULE: string = CONTENT_HASH_RULE;

export interface FsDirectorySourceOptions {
    fs: KnowledgeFs;
    /** Absolute path of the folder reviewed. */
    rootPath: string;
    rootId: string;
    title: string;
    /** Directory NAMES never walked; default {@link WORKSPACE_SKIP_DIRS}. */
    skipDirs?: ReadonlySet<string>;
    /** The stat manifest, loaded and saved once per walk; default an in-memory one for this source ({@link memoryHashCache}). */
    hashCache?: HashCache;
    /** A Node host's git fast path (`gitIndexHints`): blob ids of the tracked files clean against the index. Undefined ⇒ the stat path only. */
    gitHints?: (rootPath: string) => Promise<GitHints | undefined>;
    /** The git blob id of bytes (Node: `gitBlobId`): a hint is recorded only for bytes whose blob id is the index blob. */
    gitBlobId?: (bytes: Uint8Array) => string;
    /** Told when the stat manifest could not be loaded or saved (the walk goes on; the cost is a re-hash). */
    onHashCacheError?: (error: unknown) => void;
    /** The clock (ms) the racy rule measures against; default `Date.now`. */
    now?: () => number;
    /** The content hash of a file's bytes; default {@link DEFAULT_HASH}. A host may pass a native one that yields the SAME lowercase hex digest. */
    hash?: (bytes: Uint8Array) => string;
    /**
     * The rule `hash` follows, recorded with the stat rows so a host whose digest changes never reuses a hash of the old one.
     * Default {@link DEFAULT_HASH_RULE} with the default `hash`; a host passing its own `hash` passes its rule too (without one
     * the stat manifest is not used).
     */
    hashRule?: string;
    /**
     * Files larger than this many bytes are listed with their size and a placeholder hash, never read: for a host whose
     * plan skips them as too large (the plan classifies those by size alone). Default: every file is hashed.
     */
    skipHashAbove?: number;
    /** A walk that has listed this many files stops; default: no cap (the analyzer scope has one, {@link MAX_LISTED_FILES}). */
    maxListed?: number;
}

export { isBuilderforceState, listsFile };

/** A directory source that remembers the folders its last walk left out. */
export type FsDirectorySource = DirectorySource & {
    /** Folders the latest `list()` skipped by rule (nested checkouts, `.worktrees/`, `*.local/`, `_*_src/`), with the reason. */
    skippedFolders(): SkippedFolder[];
    /** Folders (root-relative, "" = the root) the latest `list()` saw hold a `.git` entry, directory or file: the systems of the root (PRD 41 A9). */
    gitRoots?(): string[];
    /** Whether a folder (root-relative, "" = the root) holds a `.git` entry right now, without a walk: a confirmed plan carries no walk of its own. */
    hasGit?(folder: string): Promise<boolean>;
};

export function createFsDirectorySource(opts: FsDirectorySourceOptions): FsDirectorySource {
    const { fs, rootId, title, skipDirs = WORKSPACE_SKIP_DIRS } = opts;
    const root = slashPath(opts.rootPath);
    const cache: HashCache = opts.hashCache ?? memoryHashCache();
    const now = opts.now ?? Date.now;
    const state = newWalkState();
    const underWalked = (rel: string): boolean => !isSkippedPath(rel, skipDirs, state.nestedCheckouts);

    const digest = opts.hash ?? DEFAULT_HASH;
    const hashRule = opts.hashRule ?? (opts.hash ? undefined : DEFAULT_HASH_RULE);
    const maxListed = opts.maxListed ?? Number.POSITIVE_INFINITY;
    const startWalk = (): Promise<StatWalk> => StatWalk.start({
        cache, rootId, root, rule: hashRule, digest, now,
        ...(opts.gitHints ? { gitHints: opts.gitHints } : {}),
        ...(opts.gitBlobId ? { gitBlobId: opts.gitBlobId } : {}),
        ...(opts.onHashCacheError ? { onError: opts.onHashCacheError } : {}),
    });

    const hashOf = async (rel: string, walk: StatWalk): Promise<{ hash: string; size: number }> => {
        const abs = `${root}/${rel}`;
        const st = await fs.stat(abs);
        // A file the plan skips by size needs its size only: never read, and a hash no other file can equal.
        if (opts.skipHashAbove !== undefined && st.size > opts.skipHashAbove) return { hash: `unhashed:${st.size}:${abs}`, size: st.size };
        const stat = { size: st.size, mtimeNs: st.mtimeNs ?? msToNs(st.mtime), ...(st.fileId !== undefined ? { fileId: st.fileId } : {}) };
        return { hash: await walk.hashOf(rel, stat, () => fs.readFile(abs)), size: st.size };
    };

    /** What the last walk could not see (see `listingReport`): files whose stat/hash failed, a cap hit, a consumer that stopped early. */
    let hashGaps: ListingGap[] = [];
    let walkComplete = true;

    async function* list(): AsyncIterable<{ path: string; hash: string; size: number }> {
        hashGaps = [];
        walkComplete = false; // true only once the walk reached its end
        const walk = await startWalk();
        let complete = false;
        // Saved however the walk ends: a capped walk, or a consumer that stops early, saves what it visited as a merge.
        try {
            complete = yield* walkFiles(walk);
        } finally {
            walkComplete = complete;
            await walk.end(complete);
        }
    }

    /** The last walk's gaps, so the plan retires nothing it may merely have missed: unreadable folders, unhashable files, a cap hit or a stop. */
    const listingReport = (): ListingReport => {
        const skippedFolders = [...state.unreadable, ...hashGaps];
        return { incomplete: !walkComplete || skippedFolders.length > 0, skippedFolders };
    };

    /** The walk itself; true when it reached the end (false: stopped at the cap). */
    async function* walkFiles(walk: StatWalk): AsyncGenerator<{ path: string; hash: string; size: number }, boolean> {
        let listed = 0;
        // The ONE walker (`knowledgeWalk.ts`) decides what is walked and listed; this source only hashes what it yields.
        for await (const fileRels of walkKnowledgeTree({
            readDirectory: (rel) => fs.readDirectory(rel ? `${root}/${rel}` : root),
            readText: async (rel) => new TextDecoder('utf-8').decode(await fs.readFile(`${root}/${rel}`)),
        }, { skipDirs }, state)) {
            // A folder's files are stat'ed and hashed a few at a time (a cold walk of ~16k files one await at a time
            // spent minutes in round trips); the listing order is unchanged.
            // Never starts hashing past the cap: a batch is at most what the cap still allows.
            for (let i = 0; i < fileRels.length;) {
                const batch = fileRels.slice(i, i + Math.min(HASH_CONCURRENCY, maxListed - listed));
                i += batch.length;
                const hashed = await Promise.all(batch.map(async (rel) => {
                    try {
                        return { path: rel, ...(await hashOf(rel, walk)) };
                    } catch (error) {
                        // Deleted mid-walk, or unreadable: left out of the listing but REPORTED, so a plan never retires what it merely could not hash.
                        hashGaps.push({ path: rel, reason: `unhashable: ${error instanceof Error ? error.message : String(error)}` });
                        return undefined;
                    }
                }));
                for (const file of hashed) {
                    if (!file) continue;
                    yield file;
                    if (++listed >= maxListed) return false;
                }
            }
        }
        return true;
    }

    const read = async (path: string): Promise<SourceDocument> => {
        const rel = normalizePath(path);
        return textDocument(rootId, rel, new TextDecoder('utf-8').decode(await fs.readFile(`${root}/${rel}`)));
    };

    const watch = fs.watch
        ? (cb: (paths: string[]) => void) => fs.watch!(root, (paths) => {
            const rel = paths
                .map(slashPath)
                .filter((p) => p.startsWith(`${root}/`))
                .map((p) => p.slice(root.length + 1))
                .filter((p) => listsFile(p) && underWalked(p));
            if (rel.length > 0) cb(rel);
        })
        : undefined;

    const hasGit = async (folder: string): Promise<boolean> => {
        try { return (await fs.readDirectory(folder ? `${root}/${folder}` : root)).some(([name]) => name === '.git'); } catch { return false; }
    };

    // A host that reads pdf/office files as the text of their content wraps this with `withFsDocumentText` (`@builderforce/agent-tools/documents`):
    // the extractor stays out of this module, which every Worker imports through the knowledge barrel.
    return { rootId, title, list, read, listingReport, skippedFolders: () => [...state.skipped], gitRoots: () => [...state.gitRoots].sort(), hasGit, ...(watch ? { watch } : {}) };
}
