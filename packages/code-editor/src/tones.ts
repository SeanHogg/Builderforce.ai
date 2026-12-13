/**
 * The colours and type of a code surface are TOKENS, never literals. A host hands in a `CodeTones` (the knowledge-graph
 * view maps its `--kg-*` tokens, the VS Code webview inherits the same) and these defaults are the web app's own
 * tokens, each with a `currentColor` fallback, so both themes read wherever the surface mounts.
 */

import type { CSSProperties } from 'react';

/** A CSS colour (a `var()` chain, not a resolved value): the DOM resolves it, so a theme flip needs no re-render. */
export type CssColor = string;

export interface CodeTones {
    text: CssColor;
    muted: CssColor;
    accent: CssColor;
    /** The current call (the stage's partner amber). */
    partner: CssColor;
    string: CssColor;
    number: CssColor;
    /** The surface the lines sit on, and the surface of a pinned header. */
    panel: CssColor;
    bg: CssColor;
    border: CssColor;
    diffAdded: CssColor;
    diffRemoved: CssColor;
}

export const DEFAULT_TONES: CodeTones = {
    text: 'var(--bf-text, currentColor)',
    muted: 'var(--bf-text-muted, currentColor)',
    accent: 'var(--bf-accent, currentColor)',
    partner: 'var(--bf-warning, currentColor)',
    string: 'var(--bf-success, currentColor)',
    number: 'var(--bf-link, currentColor)',
    panel: 'var(--bf-surface, transparent)',
    bg: 'var(--bf-surface, transparent)',
    border: 'var(--bf-border, currentColor)',
    diffAdded: 'var(--bf-success, currentColor)',
    diffRemoved: 'var(--bf-danger, currentColor)',
};

/** The two faces a surface reads in: the code face and the smaller meta face (lens rows). A host passes its own type scale. */
export interface CodeTypeface { mono: CSSProperties; meta: CSSProperties }

const MONO_STACK = "'JetBrains Mono', 'Fira Code', 'Cascadia Code', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

export const DEFAULT_TYPEFACE: CodeTypeface = {
    mono: { fontFamily: MONO_STACK, fontSize: 12.5, fontWeight: 400 },
    meta: { fontFamily: MONO_STACK, fontSize: 11, fontWeight: 400 },
};

/** `color-mix` of a tone into transparent: the tints a row takes (a reading band, a hovered symbol, a diff wash). */
export const tint = (tone: CssColor, percent: number): string => `color-mix(in srgb, ${tone} ${percent}%, transparent)`;
