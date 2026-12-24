/**
 * analysis/duplicateScope.ts — THE two rules every host shares for the duplicates analyzer: which files are candidates for
 * duplicate detection, and which directories one run measures. A run measures the PACKAGES its changed files live in (never the
 * whole repo), so a monorepo run costs one package and two hosts handed the same changes pick the same directories. Pure.
 */

import { duplicateLanguageOf, JS_LANGUAGE, JS_ONLY } from '@builderforce/code/duplicates';
import { isMeasuredCodePath } from '@builderforce/code/measure';
import { isInSkippedDir, isSkippedDirName } from '@builderforce/code/walk';
import { sessionPath } from '../engine/findingFacts.js';
import { sortedUnique } from '../engine/text.js';
import type { ConsolidationIntent } from '../intent/consolidationIntent.js';

/** Generated and bundled output a walk may not already skip (editor bundles, media, per-run state). */
const EXTRA_SKIPPED_DIRS: ReadonlySet<string> = new Set(['.builderforce', 'media', 'webview']);
/** Generated sources of every ecosystem: JS declarations and bundles, protobuf / gRPC stubs, .NET designer and generated files. */
const GENERATED_FILE = /\.(?:d\.[cm]?ts|min\.[cm]?js|bundle\.[cm]?js|pb\.(?:go|cc|h|swift)|g\.cs|g\.i\.cs|designer\.cs)$|_pb2(?:_grpc)?\.py$/i;

const skippedDir = (name: string): boolean => isSkippedDirName(name) || EXTRA_SKIPPED_DIRS.has(name);

/**
 * A source file worth fingerprinting: code in one of `languages` (the detector languages the host bound: `js` alone, the default,
 * when it binds no tree-sitter port), not a declaration or bundle, not inside dependency, build, generated or media directories.
 */
export function isDuplicateCandidatePath(path: string, languages: readonly string[] = JS_ONLY): boolean {
    const p = sessionPath(path);
    const language = duplicateLanguageOf(p);
    if (language === undefined || !languages.includes(language)) return false;
    return !GENERATED_FILE.test(p) && (language !== JS_LANGUAGE || isMeasuredCodePath(p)) && !isInSkippedDir(p, skippedDir);
}

/**
 * The manifest file names that make a directory a package (a scope), one per ecosystem: npm, Cargo, Go, Python, Maven, Gradle,
 * Composer, Bundler, SwiftPM, CMake, Meson; a `.csproj` by extension. The ROOT manifest never counts (a Cargo workspace's root `Cargo.toml` and a
 * monorepo's root `package.json` alike): the root is the whole repository, never a package.
 */
export const SCOPE_MANIFEST_NAMES: readonly string[] = [
    'package.json', 'Cargo.toml', 'go.mod', 'pyproject.toml', 'setup.py', 'pom.xml', 'build.gradle', 'build.gradle.kts',
    'composer.json', 'Gemfile', 'Package.swift', 'CMakeLists.txt', 'meson.build',
];
const MANIFEST_NAME_SET: ReadonlySet<string> = new Set(SCOPE_MANIFEST_NAMES);

/** Whether a path is a package manifest of any ecosystem ({@link SCOPE_MANIFEST_NAMES} or a `*.csproj`). */
export function isScopeManifestPath(path: string): boolean {
    const name = sessionPath(path).split('/').pop() ?? '';
    return MANIFEST_NAME_SET.has(name) || /\.csproj$/i.test(name);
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
    return new Set(manifests.filter(isScopeManifestPath).map((m) => dirOf(sessionPath(m))).filter((d) => d !== ''));
}

/** Drops a directory contained in another chosen one; `''` (the whole tree) contains everything. */
function outermost(dirs: readonly string[]): string[] {
    const unique = sortedUnique(dirs);
    return unique.filter((d) => !unique.some((o) => o !== d && (o === '' || d.startsWith(`${o}/`))));
}

/**
 * The directories one run measures: for each changed candidate path, the nearest directory holding a package manifest of any
 * ecosystem (`manifests`: root-relative paths; only {@link isScopeManifestPath} ones count); with none, the path's top-level folder. `''` (the whole repo)
 * only when a changed path itself sits at the root. Sorted, deduped, a directory inside another chosen one dropped.
 */
export function duplicateScopes(changed: readonly string[], manifests: readonly string[], languages: readonly string[] = JS_ONLY): string[] {
    const manifestDirs = manifestDirsOf(manifests);
    return outermost(changed.map(sessionPath).filter((p) => isDuplicateCandidatePath(p, languages)).map((p) => scopeOfDir(dirOf(p), manifestDirs)));
}

/**
 * THE directories a run measures, for every host: the packages its changed files live in plus the directories a consolidation
 * task names, deduped, a directory inside another dropped. Hosts call only this.
 */
export function measuredDirs(
    changed: readonly string[], manifests: readonly string[], intent?: ConsolidationIntent, languages: readonly string[] = JS_ONLY,
): string[] {
    return outermost([...duplicateScopes(changed, manifests, languages), ...namedDirs(intent, manifests, languages)]);
}

/**
 * The directories the files and folders a consolidation task NAMES live in, so the analyzer measures them even when the run
 * never touched them. Bare identifiers and bare file names name no directory and add none.
 */
export function namedDirs(intent: ConsolidationIntent | undefined, manifests: readonly string[], languages: readonly string[] = JS_ONLY): string[] {
    if (!intent?.consolidation) return [];
    const manifestDirs = manifestDirsOf(manifests);
    const dirs: string[] = [];
    for (const raw of intent.named) {
        const token = sessionPath(raw).replace(/\/+$/, '');
        // A bare name (`formatDate`, `dates.ts`) locates nothing: widening to the whole repo is never worth it.
        if (!token.includes('/')) continue;
        if (isDuplicateCandidatePath(token, languages)) dirs.push(scopeOfDir(dirOf(token), manifestDirs));
        else if (!/\.[A-Za-z0-9]+$/.test(token) && !isInSkippedDir(`${token}/x`, skippedDir)) dirs.push(scopeOfDir(token, manifestDirs));
    }
    return outermost(dirs);
}
