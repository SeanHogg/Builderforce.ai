/**
 * rules/support/pathGlobs.ts — a registry's `include` / `exclude` glob lists as ONE path predicate, compiled once per
 * rule input through `@builderforce/code/walk`'s `globMatcherWith` (the one glob matcher), case-sensitive so `use*.ts*` (a
 * hook file) never matches `UserCard.tsx`. A slash-free glob matches the basename. Shared by `presentational-impure`
 * and the UI rules (`hardcoded-ui-string`, `hardcoded-colour`, through {@link isUiPath}).
 */

import { globMatcherWith } from '@builderforce/code/walk';
import type { RuleInput } from '../../contract.js';
import { isTestPath, perInput } from './files.js';

export interface GlobSpec {
    readonly include: readonly string[];
    readonly exclude: readonly string[];
}

/** `path` matches some `include` glob and no `exclude` glob. */
export function globPredicate(spec: GlobSpec): (path: string) => boolean {
    const include = spec.include.map((g) => globMatcherWith(g, { caseSensitive: true }));
    const exclude = spec.exclude.map((g) => globMatcherWith(g, { caseSensitive: true }));
    return (path) => {
        const p = path.replace(/\\/g, '/');
        return include.some((m) => m(p)) && !exclude.some((m) => m(p));
    };
}

/** THE UI-file rule: a UI source file of this registry (`ui.include` / `ui.exclude`), never a test. */
export function uiPathPredicate(ui: GlobSpec): (path: string) => boolean {
    const isUi = globPredicate(ui);
    return (path) => !isTestPath(path) && isUi(path);
}

/** {@link uiPathPredicate} over this input's registry, compiled once per input. */
export function isUiPath(input: RuleInput, path: string): boolean {
    return perInput(input, 'uiPaths', () => uiPathPredicate(input.registries.ui))(path);
}
