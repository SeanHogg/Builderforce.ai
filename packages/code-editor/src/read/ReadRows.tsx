/** The reader's rows (source, lens, pinned header), each `ROW_PX` tall and a flex line, so a row index stays an offset. */

import type { CSSProperties, ReactNode } from 'react';
import { tint } from '../theme';
import { ROW_PX } from './layout';
import type { Token, TokenKind } from './syntax';
import type { LineSpan, LensMark, ReadDecorations, StickyLine } from './types';

const RAIL_PX = 3;
const OUTSIDE_OPACITY = 0.3;

const inSpan = (span: LineSpan | null | undefined, line: number): boolean => !!span && line >= span.startLine && line <= span.endLine;

/** What every row needs of the surface that is the same for all of them; `gutter` is the number column's width. */
export interface RowEnv extends ReadDecorations { tokens: readonly (readonly Token[])[]; firstLine: number; gutter: string }

const rowBox: CSSProperties = { display: 'flex', height: ROW_PX, lineHeight: `${ROW_PX}px`, whiteSpace: 'pre' };

const TOKEN_TONE: Record<Exclude<TokenKind, 'plain'>, string> = { comment: 'var(--bf-text-muted)', string: 'var(--bf-success)', number: 'var(--bf-link)', keyword: 'var(--bf-accent)' };

function TokenText({ token, line, env, interactive }: { token: Token; line: number; env: RowEnv; interactive: boolean }) {
    const custom = env.renderToken?.(token, line, interactive);
    if (custom !== undefined) return <>{custom}</>;
    return <span style={token.kind === 'plain' ? undefined : { color: TOKEN_TONE[token.kind] }}>{token.text}</span>;
}

/** The gutter cells before a row's text: type rail, glyph, line number, call column (each only when the surface has it). */
function Gutter({ env, line, badge }: { env: RowEnv; line: number | null; badge?: ReactNode }) {
    const { rails, railSpan, gutterGlyph, badgeColumn } = env;
    const mark = line === null ? undefined : rails?.get(line);
    const on = line !== null && inSpan(railSpan, line);
    return (
        <>
            {rails && <span aria-hidden="true" data-rail={mark?.kind} data-rail-on={on ? '' : undefined} style={{ flex: `0 0 ${RAIL_PX}px`, background: on ? 'var(--bf-accent)' : mark ? mark.color : 'transparent' }} />}
            {gutterGlyph?.(line)}
            <span aria-hidden="true" style={{ flex: `0 0 ${env.gutter}`, textAlign: 'right', paddingRight: 8, color: 'var(--bf-text-muted)' }}>{line}</span>
            {badgeColumn && <span style={{ flex: '0 0 3ch', textAlign: 'center' }}>{badge}</span>}
        </>
    );
}

const lineText = (env: RowEnv, line: number, interactive: boolean) => (
    <span>{(env.tokens[line - env.firstLine] ?? []).map((token, k) => <TokenText key={k} token={token} line={line} env={env} interactive={interactive} />)}</span>
);

/** One source line. `data-diff` and the wash say what a compare marked, so colour is never the only cue. */
export function SourceRow({ env, line, style, reading, onPick }: { env: RowEnv; line: number; style: CSSProperties; reading: boolean; onPick?: (() => void) | undefined }) {
    const { marks, marked, span, callLine, badges } = env;
    const isMarked = inSpan(marked, line);
    const isCall = callLine === line;
    const diff = marks?.added.has(line) ? 'added' : marks?.removed.has(line) ? 'removed' : null;
    const diffTone = diff === 'added' ? '--bf-success' : '--bf-danger';
    const wash = diff ? tint(diffTone, 16) : null;
    return (
        <div
            data-code-line={line} data-reading={reading ? '' : undefined} data-marked={isMarked ? '' : undefined} data-call-site={isCall ? '' : undefined} data-diff={diff ?? undefined}
            onClick={onPick}
            style={{
                ...rowBox, ...style,
                backgroundColor: isCall ? tint('--bf-warning', 16) : reading ? tint('--bf-text', 5) : isMarked ? tint('--bf-accent', 14) : undefined,
                // The wash is an image so it shows under the reading and hover tints too.
                backgroundImage: wash ? `linear-gradient(${wash}, ${wash})` : undefined,
                boxShadow: isCall ? 'inset 2px 0 0 var(--bf-warning)' : diff ? `inset 3px 0 0 var(${diffTone})` : undefined,
                opacity: span && !inSpan(span, line) ? OUTSIDE_OPACITY : undefined,
            }}
        >
            <Gutter env={env} line={line} badge={badges?.get(line)} />
            {lineText(env, line, true)}
        </div>
    );
}

/** The lens line above a definition, at the definition's indent, as in an editor. */
export function LensRow({ env, line, lens, style, indent }: { env: RowEnv; line: number; lens: LensMark; style: CSSProperties; indent: string }) {
    return (
        <div data-code-lens={lens.ref} data-lens-kind={lens.kind} style={{ ...rowBox, ...style, opacity: env.span && !inSpan(env.span, line) ? OUTSIDE_OPACITY : undefined }}>
            <Gutter env={env} line={null} />
            <span>{indent}{env.renderLens?.(lens, indent)}</span>
        </div>
    );
}

/** The enclosing symbols pinned above the code: no height of its own, so the rows below keep their offsets and the header draws over the top rows. */
export function StickyHeader({ env, lines, aria, onJump }: { env: RowEnv; lines: readonly StickyLine[]; aria?: string | undefined; onJump?: ((line: number) => void) | undefined }) {
    return (
        <div role="group" data-code-sticky aria-label={aria} style={{ position: 'sticky', top: 0, zIndex: 1, height: 0, overflow: 'visible' }}>
            <div style={{ background: 'var(--bf-surface)', boxShadow: '0 2px 6px color-mix(in srgb, currentColor 18%, transparent)', minWidth: 'max-content' }}>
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
