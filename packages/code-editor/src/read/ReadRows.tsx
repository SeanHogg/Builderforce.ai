/**
 * The rows of the read mode: a source row (rail, glyph, number, call badge, text), a lens row and the pinned header.
 * Every row is `ROW_PX` tall and a flex line, so the virtualized panel stays fixed-height and a row index stays an offset.
 */

import type { CSSProperties, ReactNode } from 'react';
import type { CodeTones, CodeTypeface } from '../tones';
import { tint } from '../tones';
import type { Token, TokenKind } from './syntax';
import type { LensMark, LineSpan, ReadDecorations, StickyLine } from './types';
import { ROW_PX } from './useReadWindow';

const RAIL_PX = 3;
const OUTSIDE_OPACITY = 0.3;

/** Whether `line` is inside `span`. */
export function inSpan(span: LineSpan | null | undefined, line: number): boolean {
    return !!span && line >= span.startLine && line <= span.endLine;
}

/** What every row needs of the surface that is the same for all of them. */
export interface RowEnv extends ReadDecorations {
    path: string;
    tones: CodeTones;
    typeface: CodeTypeface;
    tokens: readonly (readonly Token[])[];
    firstLine: number;
    /** The gutter number column's width. */
    gutter: string;
}

const rowBox: CSSProperties = { display: 'flex', height: ROW_PX, lineHeight: `${ROW_PX}px`, whiteSpace: 'pre' };

const TOKEN_TONE: Record<Exclude<TokenKind, 'plain'>, keyof CodeTones> = { comment: 'muted', string: 'string', number: 'number', keyword: 'accent' };

function TokenText({ token, line, env, interactive }: { token: Token; line: number; env: RowEnv; interactive: boolean }) {
    const custom = env.renderToken?.(token, line, interactive);
    if (custom !== undefined) return <>{custom}</>;
    return <span style={token.kind === 'plain' ? undefined : { color: env.tones[TOKEN_TONE[token.kind]] }}>{token.text}</span>;
}

/** The gutter cells before a row's text: type rail, glyph, line number, call column (each only when the surface has it). */
function Gutter({ env, line, badge }: { env: RowEnv; line: number | null; badge?: ReactNode }) {
    const { rails, railSpan, gutterGlyph, badgeColumn, tones } = env;
    const mark = line === null ? undefined : rails?.get(line);
    const on = line !== null && inSpan(railSpan, line);
    return (
        <>
            {rails && (line === null
                ? <span aria-hidden="true" style={{ flex: `0 0 ${RAIL_PX}px` }} />
                : <span aria-hidden="true" data-rail={mark?.kind} data-rail-on={on ? '' : undefined} style={{ flex: `0 0 ${RAIL_PX}px`, background: on ? tones.accent : mark ? mark.color : 'transparent' }} />)}
            {gutterGlyph?.(line)}
            <span aria-hidden="true" style={{ flex: `0 0 ${env.gutter}`, textAlign: 'right', paddingRight: 8, color: tones.muted }}>{line}</span>
            {badgeColumn && <span style={{ flex: '0 0 3ch', textAlign: 'center' }}>{badge}</span>}
        </>
    );
}

const lineText = (env: RowEnv, line: number, interactive: boolean) => (
    <span>{(env.tokens[line - env.firstLine] ?? []).map((token, k) => <TokenText key={k} token={token} line={line} env={env} interactive={interactive} />)}</span>
);

export interface SourceRowProps {
    env: RowEnv;
    line: number;
    style: CSSProperties;
    reading: boolean;
    onPick?: (() => void) | undefined;
}

/** One source line. `data-diff` and the wash say what a compare marked, so colour is never the only cue. */
export function SourceRow({ env, line, style, reading, onPick }: SourceRowProps) {
    const { tones, marks, marked, span, callLine, badges } = env;
    const isMarked = inSpan(marked, line);
    const isCall = callLine === line;
    const diff = marks?.added.has(line) ? 'added' : marks?.removed.has(line) ? 'removed' : null;
    const wash = diff ? tint(diff === 'added' ? tones.diffAdded : tones.diffRemoved, 16) : null;
    return (
        <div
            data-code-line={line} data-reading={reading ? '' : undefined} data-marked={isMarked ? '' : undefined} data-call-site={isCall ? '' : undefined} data-diff={diff ?? undefined}
            onClick={onPick}
            style={{
                ...rowBox, ...style,
                backgroundColor: isCall ? tint(tones.partner, 16) : reading ? tint(tones.text, 5) : isMarked ? tint(tones.accent, 14) : undefined,
                // The wash is an image so it shows under the reading and hover tints too.
                backgroundImage: wash ? `linear-gradient(${wash}, ${wash})` : undefined,
                boxShadow: isCall ? `inset 2px 0 0 ${tones.partner}` : diff ? `inset 3px 0 0 ${diff === 'added' ? tones.diffAdded : tones.diffRemoved}` : undefined,
                opacity: span && !inSpan(span, line) ? OUTSIDE_OPACITY : undefined,
            }}
        >
            <Gutter env={env} line={line} badge={badges?.get(line)} />
            {lineText(env, line, true)}
        </div>
    );
}

/** The lens line above a definition, at the definition's indent, as in an editor; `null` when the line has no lens. */
export function LensRow({ env, line, lens, style, indent }: { env: RowEnv; line: number; lens: LensMark; style: CSSProperties; indent: string }) {
    const { span } = env;
    return (
        <div data-code-lens={lens.ref} data-lens-kind={lens.kind} style={{ ...rowBox, ...env.typeface.meta, lineHeight: `${ROW_PX}px`, ...style, opacity: span && !inSpan(span, line) ? OUTSIDE_OPACITY : undefined }}>
            <Gutter env={env} line={null} />
            <span>{indent}{env.renderLens?.(lens, indent)}</span>
        </div>
    );
}

const STICKY_SHADOW = '0 2px 6px color-mix(in srgb, currentColor 18%, transparent)';

/** The enclosing symbols pinned above the code: no height of its own, so the rows below keep their offsets and the header draws over the top rows. */
export function StickyHeader({ env, lines, aria, onJump }: { env: RowEnv; lines: readonly StickyLine[]; aria?: string | undefined; onJump?: ((line: number) => void) | undefined }) {
    return (
        <div role="group" data-code-sticky aria-label={aria} style={{ position: 'sticky', top: 0, zIndex: 1, height: 0, overflow: 'visible' }}>
            <div style={{ background: env.tones.bg, boxShadow: STICKY_SHADOW, minWidth: 'max-content' }}>
                {lines.map((s) => (
                    <button
                        key={s.key} type="button" data-sticky-line={s.line} onClick={onJump ? () => onJump(s.line) : undefined}
                        style={{ ...rowBox, width: '100%', border: 0, padding: 0, font: 'inherit', color: 'inherit', background: 'transparent', cursor: onJump ? 'pointer' : 'default', textAlign: 'left' }}
                    >
                        <Gutter env={env} line={s.line} />
                        {lineText(env, s.line, false)}
                    </button>
                ))}
            </div>
        </div>
    );
}
