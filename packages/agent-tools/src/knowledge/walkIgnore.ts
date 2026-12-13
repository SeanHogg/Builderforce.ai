/**
 * knowledge/walkIgnore.ts — the `.gitignore` rules a walk applies AS IT GOES, so an ignored folder is never read.
 *
 * `planReview` drops what `.gitignore` excludes AFTER the walk, so a root that is no git work tree (several repos side by
 * side) used to stat and hash every ignored file of every nested repo first. This learns each folder's `.gitignore` the
 * moment the walk reads that folder (nested repos' included, each scoped to its own folder by memory's `ignoreSourcesOf`)
 * and answers "is this path excluded" with memory's own matcher, so the walk and the plan agree. Pure of `fs`.
 */

import { ignoreMatcher, ignoreSourcesOf } from '@seanhogg/builderforce-memory/knowledge';

export interface WalkIgnore {
    /** Reads the `.gitignore` at `rel` (root-relative) when it is one; a read failure is returned, never swallowed. */
    learn(rel: string): Promise<{ error: string } | undefined>;
    /** Whether the review's ignore rules exclude this file. */
    ignoresFile(rel: string): boolean;
    /** Whether the rules exclude this folder itself (its path, and the path with a trailing `/`), never merely some of its contents. */
    ignoresDir(rel: string): boolean;
}

/** `readText` returns the file's text; the walk's host supplies it (undefined port ⇒ no rules are learned). */
export function createWalkIgnore(readText: (rel: string) => Promise<string>): WalkIgnore {
    const texts: Array<{ text: string; base: string }> = [];
    let matcher: ((path: string) => boolean) | undefined;
    return {
        async learn(rel) {
            const sources = ignoreSourcesOf([rel]);
            if (sources.length === 0) return undefined;
            try {
                const text = await readText(rel);
                for (const source of sources) texts.push({ text, base: source.base });
                matcher = ignoreMatcher(texts);
                return undefined;
            } catch (error) {
                return { error: error instanceof Error ? error.message : String(error) };
            }
        },
        ignoresFile: (rel) => matcher?.(rel) ?? false,
        // Git's rule: a file under an excluded folder cannot be re-included, so a folder is pruned only when the FOLDER itself matches
        // (`foo/` does; `foo/*` with `!foo/keep` does not - its folder stays walked so `keep` is found). The matcher answers `foo/*`
        // for the path `foo/` too, so a trailing-slash match only prunes when no `!` rule could re-include something below the folder.
        ignoresDir: (rel) => !!matcher && (matcher(rel) || (matcher(`${rel}/`) && !reincludesBelow(texts, rel))),
    };
}

/** Could a `!` rule of the learned ignore files re-include something below `rel`? (Conservative: a leading wildcard may.) */
function reincludesBelow(texts: ReadonlyArray<{ text: string; base: string }>, rel: string): boolean {
    for (const { text, base } of texts) {
        const prefix = base ? `${base}/` : '';
        for (const line of text.split(/\r?\n/)) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('!')) continue;
            const pattern = trimmed.slice(1).replace(/^\//, '');
            const anchored = `${prefix}${pattern}`;
            if (pattern.startsWith('*') || anchored.startsWith(`${rel}/`)) return true;
        }
    }
    return false;
}
