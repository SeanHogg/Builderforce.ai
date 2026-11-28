/**
 * The files changed since the last finished review, per root: the ONE set the chip ("N files changed since 10:42"), the Run button ("Update review"), the
 * Answer's as-of line and the Review tab's "Changed since then" card all read. A tiny external store (so every reader sees one set) kept in the viewer's
 * storage per root, so it survives a webview reload.
 *
 * Fed by the host's live patches (`KnowledgeGraphPatch.edited`, `useLiveGraph`) and by an applied fix (`useChangeTrackedSource`, the design prototype's
 * `touched()`); cleared when a review of the root finishes. Every entry remembers WHEN it was marked, so a review clears only what changed before it
 * started: a file saved while the review ran is not covered by it and stays. Root-relative paths, sorted, never repeated.
 */

import { useCallback, useSyncExternalStore } from 'react';
import { readStored, writeStored } from './viewerStorage';

const KEY = 'kg.changedSinceReview.';
const EMPTY: readonly string[] = Object.freeze([]);

/** One changed file and when (epoch ms) it was marked. */
interface Entry { path: string; at: number }

const entries = new Map<string, readonly Entry[]>();
const paths = new Map<string, readonly string[]>();
const listeners = new Set<() => void>();

/** The stored shape: `{ path, at }` entries; an older store held bare path strings, which count as marked at 0 (before any review started). */
function parseStored(stored: unknown): Entry[] {
    if (!Array.isArray(stored)) return [];
    const out: Entry[] = [];
    for (const item of stored) {
        if (typeof item === 'string') out.push({ path: item, at: 0 });
        else if (item && typeof item === 'object' && typeof (item as Entry).path === 'string') {
            const at = (item as Entry).at;
            out.push({ path: (item as Entry).path, at: typeof at === 'number' && Number.isFinite(at) ? at : 0 });
        }
    }
    return out;
}

const byPath = (a: Entry, b: Entry): number => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);

function load(root: string): readonly Entry[] {
    const hit = entries.get(root);
    if (hit) return hit;
    const seen = new Map<string, Entry>();
    for (const e of parseStored(readStored(KEY + root))) if (e.path && !seen.has(e.path)) seen.set(e.path, e);
    const list = Object.freeze([...seen.values()].sort(byPath));
    entries.set(root, list);
    paths.set(root, list.length > 0 ? Object.freeze(list.map((e) => e.path)) : EMPTY);
    return list;
}

function save(root: string, next: readonly Entry[]): void {
    const list = Object.freeze([...next].sort(byPath));
    entries.set(root, list);
    paths.set(root, list.length > 0 ? Object.freeze(list.map((e) => e.path)) : EMPTY);
    writeStored(KEY + root, list);
    for (const l of listeners) l();
}

/** The files changed since the root's last finished review (a stable array until the set changes). */
export function changedSince(root: string | null | undefined): readonly string[] {
    if (!root) return EMPTY;
    load(root);
    return paths.get(root) ?? EMPTY;
}

/** Adds files to the root's set (a patch's `edited`, an applied fix's paths), marked now. A set that gains nothing is not re-announced. */
export function markChanged(root: string | null | undefined, files: readonly string[] | undefined, at: number = Date.now()): void {
    if (!root || !files || files.length === 0) return;
    const have = load(root);
    const known = new Set(have.map((e) => e.path));
    const fresh = [...new Set(files)].filter((f) => f && !known.has(f));
    if (fresh.length === 0) return;
    save(root, [...have, ...fresh.map((path) => ({ path, at }))]);
}

/**
 * A review of the root finished. `before` is when it started (epoch ms): only files marked before it are covered by it, so a file saved while it ran stays
 * in the set. No `before` clears everything.
 */
export function clearChanged(root: string | null | undefined, before?: number): void {
    if (!root) return;
    const have = load(root);
    if (have.length === 0) return;
    const kept = before === undefined ? [] : have.filter((e) => e.at >= before);
    if (kept.length === have.length) return;
    save(root, kept);
}

function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

/** The root's changed-since-review files; re-renders when the set moves. */
export function useChangedSinceReview(root: string | null | undefined): readonly string[] {
    const read = useCallback(() => changedSince(root), [root]);
    return useSyncExternalStore(subscribe, read, read);
}

/** Forgets what this module holds in memory (tests: the storage is cleared by the test, then the next read loads it again). */
export function forgetChangedCache(): void {
    entries.clear();
    paths.clear();
}
