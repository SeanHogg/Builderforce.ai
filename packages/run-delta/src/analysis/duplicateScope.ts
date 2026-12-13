/**
 * analysis/duplicateScope.ts — THE two rules every host shares for the duplicates analyzer: which files are candidates for
 * duplicate detection, and which directories one run measures. A run measures the PACKAGES its changed files live in (never the
 * whole repo), so a monorepo run costs one package and two hosts handed the same changes pick the same directories. Pure.
 */

import { isMeasuredCodePath } from '@builderforce/code/measure';
import { isInSkippedDir, isSkippedDirName } from '@builderforce/code/walk';
import { sessionPath } from '../engine/findingFacts.js';
import { sortedUnique } from '../engine/text.js';
import type { ConsolidationIntent } from '../intent/consolidationIntent.js';

const CANDIDATE_EXTENSION = /\.(?:[cm]?[jt]s|[jt]sx)$/i;
/** Generated and bundled output a walk may not already skip (editor bundles, media, per-run state). */
const EXTRA_SKIPPED_DIRS: ReadonlySet<string> = new Set(['.builderforce', 'media', 'webview']);
const GENERATED_FILE = /\.(?:d\.[cm]?ts|min\.[cm]?js|bundle\.[cm]?js)$/i;

const skippedDir = (name: string): boolean => isSkippedDirName(name) || EXTRA_SKIPPED_DIRS.has(name);

/** A source file worth fingerprinting: JS/TS code, not a declaration or bundle, not inside dependency, build, generated or media directories. */
export function isDuplicateCandidatePath(path: string): boolean {
    const p = sessionPath(path);
    return CANDIDATE_EXTENSION.test(p) && !GENERATED_FILE.test(p) && isMeasuredCodePath(p) && !isInSkippedDir(p, skippedDir);
}

const dirOf = (path: string): string => {
    const at = path.lastIndexOf('/');
    return at < 0 ? '' : path.slice(0, at);
};

/** The nearest directory at or above `dir` holding a manifest (the root manifest does not count), else the top-level folder, else `''`. */
function scopeOfDir(dir: string, manifestDirs: ReadonlySet<string>): string {
    for (let d = dir; d !== ''; d = dirOf(d)) if (manifestDirs.has(d)) return d;
    return dir.split('/')[0] ?? '';
}

function manifestDirsOf(manifests: readonly string[]): Set<string> {
    return new Set(manifests.map((m) => dirOf(sessionPath(m))).filter((d) => d !== ''));
}

/** Drops a directory contained in another chosen one; `''` (the whole tree) contains everything. */
function outermost(dirs: readonly string[]): string[] {
    const unique = sortedUnique(dirs);
    return unique.filter((d) => !unique.some((o) => o !== d && (o === '' || d.startsWith(`${o}/`))));
}

/**
 * The directories one run measures: for each changed candidate path, the nearest directory holding a `package.json`
 * (`manifests`: root-relative paths of the package.json files); with none, the path's top-level folder. `''` (the whole repo)
 * only when a changed path itself sits at the root. Sorted, deduped, a directory inside another chosen one dropped.
 */
export function duplicateScopes(changed: readonly string[], manifests: readonly string[]): string[] {
    const manifestDirs = manifestDirsOf(manifests);
    return outermost(changed.map(sessionPath).filter(isDuplicateCandidatePath).map((p) => scopeOfDir(dirOf(p), manifestDirs)));
}

/**
 * THE directories a run measures, for every host: the packages its changed files live in plus the directories a consolidation
 * task names, deduped, a directory inside another dropped. Hosts call only this.
 */
export function measuredDirs(changed: readonly string[], manifests: readonly string[], intent?: ConsolidationIntent): string[] {
    return outermost([...duplicateScopes(changed, manifests), ...namedDirs(intent, manifests)]);
}

/**
 * The directories the files and folders a consolidation task NAMES live in, so the analyzer measures them even when the run
 * never touched them. Bare identifiers and bare file names name no directory and add none.
 */
export function namedDirs(intent: ConsolidationIntent | undefined, manifests: readonly string[]): string[] {
    if (!intent?.consolidation) return [];
    const manifestDirs = manifestDirsOf(manifests);
    const dirs: string[] = [];
    for (const raw of intent.named) {
        const token = sessionPath(raw).replace(/\/+$/, '');
        // A bare name (`formatDate`, `dates.ts`) locates nothing: widening to the whole repo is never worth it.
        if (!token.includes('/')) continue;
        if (isDuplicateCandidatePath(token)) dirs.push(scopeOfDir(dirOf(token), manifestDirs));
        else if (!/\.[A-Za-z0-9]+$/.test(token) && !isInSkippedDir(`${token}/x`, skippedDir)) dirs.push(scopeOfDir(token, manifestDirs));
    }
    return outermost(dirs);
}
