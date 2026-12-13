/** What the reader takes. Decorations are DATA and render slots: the package knows rows, rails and tints, never what a symbol or a call is (that is the host's graph). */

import type { CSSProperties, ReactNode } from 'react';
import type { CodeMarks } from '../diff';
import type { Token } from './syntax';

export interface LineSpan { startLine: number; endLine: number }
/** A lens line above a definition: its identity (`data-code-lens`) and kind (`data-lens-kind`). */
export interface LensMark { ref: string; kind: string }
/** A line pinned above the code (the enclosing symbols of its top line). */
export interface StickyLine { key: string; line: number }

export interface ReadSurfaceProps {
    lines: readonly string[];
    /** The source line number of `lines[0]`. */
    firstLine: number;
    /** The host's own theme: `--bf-*` overrides and type, on the reader's root. */
    style?: CSSProperties | undefined;

    // Decorations.
    /** The innermost symbol kind per line: a rail before the line number (`kind` is `data-rail`, `color` its tone). */
    rails?: ReadonlyMap<number, { kind: string; color: string }> | null | undefined;
    /** The lines of the symbol being read: their rail is the accent. */
    railSpan?: LineSpan | null | undefined;
    /** A lens line above each of these lines (one row tall, like every row); `renderLens` draws its content after the gutter, `indent` being the definition's own. */
    lens?: ReadonlyMap<number, LensMark> | null | undefined;
    renderLens?: ((lens: LensMark, indent: string) => ReactNode) | undefined;
    /** The gutter's glyph cell (the host draws the whole cell, its own width); a `null` line is a lens row. */
    gutterGlyph?: ((line: number | null) => ReactNode) | undefined;
    /** A badge in the call column on each of these lines; `badgeColumn` says whether the column exists. */
    badges?: ReadonlyMap<number, ReactNode> | undefined;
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

    // Following.
    /** Scroll this source line into view (to the reading line when following, else the top). */
    scrollLine?: number | undefined;
    /** The source line on the reading line whenever it changes; its presence makes the panel a FOLLOWING one, highlighting that row. */
    onReadingLine?: ((line: number) => void) | undefined;
    /** The source lines on screen whenever they change (after a scroll or a measure). */
    onViewport?: ((first: number, last: number) => void) | undefined;
    /** A row was clicked: read that line; `cursorLine` is the reading row until the code scrolls. */
    onPickLine?: ((line: number) => void) | undefined;
    cursorLine?: number | null | undefined;
    /** Escape in the lines. */
    onOut?: (() => void) | undefined;

    // Sticky header.
    /** The enclosing symbols pinned above the code for its top line; `onJump` is a click on one, `stickyAria` its label. */
    sticky?: ((firstLine: number) => readonly StickyLine[]) | undefined;
    onJump?: ((line: number) => void) | undefined;
    stickyAria?: string | undefined;
}

/** The decorations alone: what a host builds for the reader. */
export type ReadDecorations = Pick<ReadSurfaceProps, 'rails' | 'railSpan' | 'lens' | 'renderLens' | 'gutterGlyph' | 'badges' | 'badgeColumn' | 'callLine' | 'marks' | 'marked' | 'span' | 'renderToken'>;
