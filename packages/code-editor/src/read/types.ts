/**
 * What the read mode takes. The decorations a host layers over the plain reader (symbol rails, lens lines, call badges,
 * diff marks, a hovered span) are DATA and render slots here: the package knows rows, rails and tints, never what a
 * symbol or a call is (that is the host's graph).
 */

import type { ReactNode } from 'react';
import type { CodeMarks } from '../diff';
import type { CodeTones, CodeTypeface } from '../tones';
import type { Token } from './syntax';

export interface LineSpan { startLine: number; endLine: number }

/** A symbol rail in the gutter: the kind (`data-rail`) and the colour its lines take. */
export interface RailMark { kind: string; color: string }

/** A lens line above a definition: its identity (`data-code-lens`) and kind (`data-lens-kind`). */
export interface LensMark { ref: string; kind: string }

/** A line pinned above the code (the enclosing symbols of its top line). */
export interface StickyLine { key: string; line: number }

export interface ReadDecorations {
    /** The innermost symbol kind per line: a rail before the line number. */
    rails?: ReadonlyMap<number, RailMark> | null | undefined;
    /** The lines of the symbol being read: their rail is the accent. */
    railSpan?: LineSpan | null | undefined;
    /** A lens line above each of these lines (one row tall, like every row). */
    lens?: ReadonlyMap<number, LensMark> | null | undefined;
    /** The content of the lens line of `lens`, after its gutter columns; `indent` is the definition's own. */
    renderLens?: ((lens: LensMark, indent: string) => ReactNode) | undefined;
    /** The gutter's glyph cell (the host draws the whole cell, its own width): given when the host has facts to show; `null` line is a lens row. */
    gutterGlyph?: ((line: number | null) => ReactNode) | undefined;
    /** A badge in the call column on each of these lines (the first call on a line owns it). */
    badges?: ReadonlyMap<number, ReactNode> | undefined;
    /** Whether the call column exists (rows of a method with calls). */
    badgeColumn?: boolean | undefined;
    /** The line of the current call: tinted on the partner colour. */
    callLine?: number | null | undefined;
    /** The lines of this version the other lacks: tinted added / removed (`data-diff`). */
    marks?: CodeMarks | null | undefined;
    /** The lines of the symbol hovered on the stage: those rows are tinted. */
    marked?: LineSpan | null | undefined;
    /** The open method's lines; rows outside it are dimmed. */
    span?: LineSpan | null | undefined;
    /** Draws a token; `interactive` is false in a pinned header. Returning nothing draws the plain coloured span. */
    renderToken?: ((token: Token, line: number, interactive: boolean) => ReactNode | undefined) | undefined;
}

export interface ReadFollowing {
    /** Scroll this source line into view (to the reading line when following, else the top). */
    scrollLine?: number | undefined;
    /** The source line on the reading line whenever it changes; its presence makes the panel a FOLLOWING one, highlighting that row. */
    onReadingLine?: ((line: number) => void) | undefined;
    /** The source lines on screen whenever they change (after a scroll or a measure). */
    onViewport?: ((first: number, last: number) => void) | undefined;
    /** A row was clicked: read that line. */
    onPickLine?: ((line: number) => void) | undefined;
    /** A clicked line: it is the reading row until the code scrolls. */
    cursorLine?: number | null | undefined;
    /** Escape in the lines. */
    onOut?: (() => void) | undefined;
}

export interface ReadSticky {
    /** The enclosing symbols pinned above the code for its top line. */
    sticky?: ((firstLine: number) => readonly StickyLine[]) | undefined;
    onJump?: ((line: number) => void) | undefined;
    stickyAria?: string | undefined;
}

export interface ReadSurfaceProps extends ReadDecorations, ReadFollowing, ReadSticky {
    /** The path, handed to `renderToken` hosts that resolve names per file. */
    path: string;
    lines: readonly string[];
    /** The source line number of `lines[0]`. */
    firstLine: number;
    tones?: CodeTones | undefined;
    typeface?: CodeTypeface | undefined;
}
