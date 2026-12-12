/**
 * The Changes sheet's data, pure: the files grouped by folder, the totals, the letter of a status, how a path names a graph node and what the picture paints
 * for the set (every edited shape, and the folders that hold one). Nothing here reads React, the port or the DOM.
 */

import { srcRef } from '@seanhogg/builderforce-memory/knowledge';
import type { DiffKind } from '../../compute/compare';
import { dirKey } from '../../compute/tasks/markSet';
import { dirParts } from '../../map/folderTree';
import type { WorkingChange, WorkingChangeStatus } from './types';

export type StatusLetter = 'A' | 'M' | 'D' | 'R';

export const STATUS_LETTER: Readonly<Record<WorkingChangeStatus, StatusLetter>> = { added: 'A', modified: 'M', deleted: 'D', renamed: 'R' };

/** How the stage paints a file of this status: a new file is added, a deleted one removed, anything else changed. */
export const diffKindOfStatus = (status: WorkingChangeStatus): DiffKind => (status === 'added' ? 'added' : status === 'deleted' ? 'removed' : 'changed');

/** The graph ref of a file of the reviewed root (`src:<root>::<path>`). */
export const changeRef = (rootId: string, path: string): string => srcRef(rootId, path);

export const fileNameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

/** The folder a path sits in, with its trailing slash; `./` for a file at the root. */
export const folderOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1) : './');

export interface FolderGroup { dir: string; files: readonly WorkingChange[] }

/** The files grouped by folder, folders and the files in them in path order (the rows do not reshuffle between pushes). */
export function groupByFolder(files: readonly WorkingChange[]): FolderGroup[] {
    const groups = new Map<string, WorkingChange[]>();
    for (const file of [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))) {
        const dir = folderOf(file.path);
        const list = groups.get(dir);
        if (list) list.push(file); else groups.set(dir, [file]);
    }
    return [...groups].map(([dir, list]) => ({ dir, files: list }));
}

export interface ChangeTotals {
    files: number;
    added: number;
    removed: number;
    /** At least one file carries line counts: the +/- totals are real (a host with none shows no totals, never "+0 -0"). */
    counted: boolean;
}

export function changeTotals(files: readonly WorkingChange[]): ChangeTotals {
    let added = 0, removed = 0, counted = false;
    for (const file of files) {
        if (file.added !== undefined || file.removed !== undefined) counted = true;
        added += file.added ?? 0;
        removed += file.removed ?? 0;
    }
    return { files: files.length, added, removed, counted };
}

/**
 * What the picture paints while the sheet is open, as `paintMarks`' diff input: each edited file's ref by its status, and `dir:` keys for the folders above it
 * (`changed`, unless a file of its own already named them). A file the graph does not hold simply paints nothing.
 */
export function changePaint(rootId: string, files: readonly WorkingChange[]): Map<string, DiffKind> {
    const out = new Map<string, DiffKind>();
    const ancestors = new Set<string>();
    for (const file of files) {
        const ref = changeRef(rootId, file.path);
        out.set(ref, diffKindOfStatus(file.status));
        const parts = dirParts(ref) ?? [];
        for (let n = 0; n <= parts.length; n++) ancestors.add(dirKey(parts.slice(0, n).join('/')));
    }
    for (const key of ancestors) if (!out.has(key)) out.set(key, 'changed');
    return out;
}

/** "2 minutes ago" in the host's language; `undefined` for a missing or unreadable time. */
export function relativeTime(iso: string | undefined, now: number, locale?: string): string | undefined {
    const at = iso ? Date.parse(iso) : NaN;
    if (!Number.isFinite(at)) return undefined;
    const seconds = Math.round((at - now) / 1000);
    const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
    const abs = Math.abs(seconds);
    if (abs < 45) return format.format(0, 'second');
    if (abs < 3600) return format.format(Math.round(seconds / 60), 'minute');
    if (abs < 86400) return format.format(Math.round(seconds / 3600), 'hour');
    return format.format(Math.round(seconds / 86400), 'day');
}
