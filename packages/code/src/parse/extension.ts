/**
 * extension.ts — the ONE "lower-case final extension of a path" function. Split out of
 * codeMask.ts so symbols.ts and codeMask.ts (which imports symbols) can both use it without
 * an import cycle. Exported to hosts through `@builderforce/code/parse`.
 */

/**
 * The lower-case final extension of a path (no dot), or '' when there is none. Only `/` splits
 * directories (a `\` is not normalised here — callers with Windows paths normalise first); a
 * leading-dot-only name (`.env`) has no extension.
 */
export function extensionOf(path: string): string {
    const base = path.slice(path.lastIndexOf('/') + 1);
    const dot = base.lastIndexOf('.');
    return dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
}
