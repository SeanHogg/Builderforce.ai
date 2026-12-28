/**
 * analysis/duplicateScope.ts — THE two rules every host shares for the duplicates analyzer: which files are candidates for
 * duplicate detection, and which directories one run measures. A run measures the PACKAGES its changed files live in (never the
 * whole repo), so a monorepo run costs one package and two hosts handed the same changes pick the same directories. Pure.
 */

import { isGeneratedCopy } from './generatedCopies.mjs';
import { duplicateLanguageOf, JS_LANGUAGE, JS_ONLY } from '@builderforce/code/duplicates';
import { isMeasuredCodePath } from '@builderforce/code/measure';
import { type Ecosystem, isInSkippedDir, isScopeManifestName, isSkippedDirName, scopeEcosystemsOfManifest } from '@builderforce/code/walk';
import { sessionPath } from '../engine/findingFacts.js';
import { sortedUnique } from '../engine/text.js';
import type { ConsolidationIntent } from '../intent/consolidationIntent.js';

/** Generated and bundled output a walk may not already skip (editor bundles, media, per-run state). */
const EXTRA_SKIPPED_DIRS: ReadonlySet<string> = new Set(['.builderforce', 'media', 'webview']);
/**
 * Generated sources of every ecosystem: JS declarations and bundles, protobuf / gRPC / grpc-gateway stubs, .NET designer and
 * generated files, Kubernetes code-generator output (`zz_generated.*`, any extension).
 */
const GENERATED_FILE = /\.(?:d\.[cm]?ts|min\.[cm]?js|bundle\.[cm]?js|pb\.(?:go|cc|h|swift)|pb\.gw\.go|g\.cs|g\.i\.cs|designer\.cs)$|_pb2(?:_grpc)?\.py$|(?:^|\/)zz_generated\.[^/]+$/i;

/** wasm-bindgen's copied JS snippets: `snippets/<crate>-<16 lowercase hex>/…`. Any other `snippets/` folder is ordinary code. */
const WASM_BINDGEN_SNIPPET = /(?:^|\/)snippets\/[^/]+-[0-9a-f]{16}\//;

const skippedDir = (name: string): boolean => isSkippedDirName(name) || EXTRA_SKIPPED_DIRS.has(name);

/**
 * A source file worth fingerprinting: code in one of `languages` (the detector languages the host bound: `js` alone, the default,
 * when it binds no tree-sitter port), not a declaration or bundle, not inside dependency, build, generated or media directories.
 */
export function isDuplicateCandidatePath(path: string, languages: readonly string[] = JS_ONLY): boolean {
    const p = sessionPath(path);
    const language = duplicateLanguageOf(p);
    if (language === undefined || !languages.includes(language)) return false;
    return !isGeneratedCopy(p) && !GENERATED_FILE.test(p) && !WASM_BINDGEN_SNIPPET.test(p) && (language !== JS_LANGUAGE || isMeasuredCodePath(p)) && !isInSkippedDir(p, skippedDir);
}

/**
 * The manifest file names that make a directory a package (a scope), from the ONE ecosystem registry (`ECOSYSTEMS` in
 * `@builderforce/code/walk`): npm, Cargo, Go, Python, Maven, Gradle, Composer, Bundler, SwiftPM, CMake, Meson; a `.csproj` by
 * pattern. The ROOT manifest never counts (a Cargo workspace's root `Cargo.toml` and a monorepo's root `package.json` alike): the
 * root is the whole repository, never a package.
 */
export { SCOPE_MANIFEST_NAMES } from '@builderforce/code/walk';

const nameOf = (path: string): string => sessionPath(path).split('/').pop() ?? '';

/** Whether a path is a package manifest of any ecosystem (a registry scope manifest, by name or pattern). */
export function isScopeManifestPath(path: string): boolean {
    return isScopeManifestName(nameOf(path));
}

const dirOf = (path: string): string => {
    const at = path.lastIndexOf('/');
    return at < 0 ? '' : path.slice(0, at);
};

/** Each non-root directory holding a scope manifest, with the ecosystems those manifests belong to. */
type ManifestIndex = ReadonlyMap<string, ReadonlySet<Ecosystem>>;

function manifestIndexOf(manifests: readonly string[]): ManifestIndex {
    const index = new Map<string, Set<Ecosystem>>();
    for (const manifest of manifests) {
        const dir = dirOf(sessionPath(manifest));
        const ecosystems = scopeEcosystemsOfManifest(nameOf(manifest));
        if (dir === '' || ecosystems.length === 0) continue;
        const at = index.get(dir) ?? new Set<Ecosystem>();
        for (const ecosystem of ecosystems) at.add(ecosystem);
        index.set(dir, at);
    }
    return index;
}

/**
 * The scope of `dir` (the root manifest does not count): with a `language`, the nearest directory at or above it holding a
 * manifest of an ecosystem that holds that language — for an `outermost` ecosystem (CMake, Meson) the OUTERMOST such
 * directory, so a sub-`CMakeLists.txt` does not split its project; with none (a named folder), the nearest directory holding any
 * manifest. No such directory: the top-level folder, else `''`.
 */
function scopeOfDir(dir: string, index: ManifestIndex, language?: string): string {
    let outer: string | undefined;
    for (let d = dir; d !== ''; d = dirOf(d)) {
        const ecosystems = [...(index.get(d) ?? [])].filter((e) => language === undefined || e.languages.includes(language));
        if (ecosystems.length === 0) continue;
        if (language === undefined || (outer === undefined && ecosystems.some((e) => !e.outermost))) return d;
        if (ecosystems.some((e) => e.outermost)) outer = d;
    }
    return outer ?? dir.split('/')[0] ?? '';
}

/** The scope of a candidate file: its directory's, by the file's detector language. */
const scopeOfFile = (path: string, index: ManifestIndex): string => scopeOfDir(dirOf(path), index, duplicateLanguageOf(path));

/** Drops a directory contained in another chosen one; `''` (the whole tree) contains everything. */
function outermost(dirs: readonly string[]): string[] {
    const unique = sortedUnique(dirs);
    return unique.filter((d) => !unique.some((o) => o !== d && (o === '' || d.startsWith(`${o}/`))));
}

/**
 * The directories one run measures: for each changed candidate path, the nearest directory holding a package manifest of an
 * ecosystem that holds the path's language (`manifests`: root-relative paths; only {@link isScopeManifestPath} ones count; the
 * outermost one for CMake / Meson); with none, the path's top-level folder. `''` (the whole repo) only when a changed path itself
 * sits at the root. Sorted, deduped, a directory inside another chosen one dropped.
 */
export function duplicateScopes(changed: readonly string[], manifests: readonly string[], languages: readonly string[] = JS_ONLY): string[] {
    const index = manifestIndexOf(manifests);
    return outermost(changed.map(sessionPath).filter((p) => isDuplicateCandidatePath(p, languages)).map((p) => scopeOfFile(p, index)));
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
    const index = manifestIndexOf(manifests);
    const dirs: string[] = [];
    for (const raw of intent.named) {
        const token = sessionPath(raw).replace(/\/+$/, '');
        // A bare name (`formatDate`, `dates.ts`) locates nothing: widening to the whole repo is never worth it.
        if (!token.includes('/')) continue;
        if (isDuplicateCandidatePath(token, languages)) dirs.push(scopeOfFile(token, index));
        else if (!/\.[A-Za-z0-9]+$/.test(token) && !isInSkippedDir(`${token}/x`, skippedDir)) dirs.push(scopeOfDir(token, index));
    }
    return outermost(dirs);
}
