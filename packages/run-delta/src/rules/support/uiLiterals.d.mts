export const UI_TEXT_ATTRIBUTES: readonly string[];

export function isGuardedPath(path: string): boolean;

export interface HardcodedString {
    /** 1-based line. */
    ln: number;
    /** The attribute name, or `jsx-text`. */
    kind: string;
    text: string;
}

/**
 * How an attribute name is bounded on its left: `word` (default, the frontend guard's `\b`: `data-title` reads as `title`) or
 * `own` (`(?<![\w-])`: a `data-*` attribute is never copy — the run-delta rule's scoped reading).
 */
export type AttributeBoundary = "word" | "own";

export function findHardcodedStrings(src: string, options?: { attributes?: readonly string[]; boundary?: AttributeBoundary }): HardcodedString[];

/**
 * Which hexes count: `any` (default, the design-scale guard's reading: every hex) or `painting` (the run-delta rule's scoped
 * reading: not a `var()` fallback, a `--token:` declaration or an `#id` selector).
 */
export type HexScope = "any" | "painting";

/** Files (relative to the frontend's `src/`) a literal colour is correct in; each entry's reason is in the source. */
export const COLOUR_EXEMPT: readonly RegExp[];

/** Where {@link COLOUR_EXEMPT}'s paths sit in the repository (`frontend/src/`). */
export const COLOUR_EXEMPT_ROOT: string;

/** One {@link COLOUR_EXEMPT} entry as a repo-path regex source, anchored at {@link COLOUR_EXEMPT_ROOT} when the entry is anchored. */
export function repoColourExempt(entry: RegExp): string;

export function blankCharacterReferences(text: string): string;

export function hasLiteralHex(text: string, options?: { hex?: HexScope }): boolean;

export function lockedColourSlots(text: string): Array<{ index: number; slot: string }>;

export interface ColourLiteral {
    index: number;
    length: number;
    /** A lower-cased hex (`#0a0f1a`) or the function name (`rgba`, `hsl`). */
    literal: string;
}

export function colourLiterals(text: string, options?: { hex?: HexScope }): ColourLiteral[];
