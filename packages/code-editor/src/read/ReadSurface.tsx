/**
 * The read mode (AE-G060): source lines in a fixed-row, virtualized panel, syntax-light and coloured by theme tones.
 * Decorations are data and slots on the props (`types.ts`): type rails, lens lines, call badges, diff marks, a hovered
 * span, a pinned header. The reader owns rows, scrolling and the reading line; a host owns what a symbol or a call is.
 *
 * It is NOT Monaco: the VS Code webview mounts it without any editor bundle, and it renders on every drill step.
 */

import { useMemo } from 'react';
import { DEFAULT_TONES, DEFAULT_TYPEFACE } from '../tones';
import { LensRow, SourceRow, StickyHeader, type RowEnv } from './ReadRows';
import { syntaxLight } from './syntax';
import type { ReadSurfaceProps } from './types';
import { ROW_PX, useReadWindow } from './useReadWindow';

export function ReadSurface(props: ReadSurfaceProps) {
    const {
        path, lines, firstLine, lens, onOut, onPickLine, cursorLine, onReadingLine, stickyAria, onJump, tones = DEFAULT_TONES, typeface = DEFAULT_TYPEFACE,
        rails, railSpan, gutterGlyph, badges, badgeColumn, callLine, marks, marked, span, renderLens, renderToken,
    } = props;
    const tokens = useMemo(() => syntaxLight(lines), [lines]);
    const { layout, scroll, reading, stuck } = useReadWindow(props);
    const { ref, onScroll, from, to, virtual } = scroll;
    const total = layout.rows.length;
    const last = firstLine + Math.max(lines.length, 1) - 1;
    const readRow = cursorLine ?? reading;
    const env: RowEnv = { path, tones, typeface, tokens, firstLine, gutter: `${String(last).length + 1}ch`, rails, railSpan, gutterGlyph, badges, badgeColumn, callLine, marks, marked, span, lens, renderLens, renderToken };
    const placed = (r: number) => (virtual ? { position: 'absolute' as const, top: r * ROW_PX, left: 0, right: 0 } : {});

    return (
        <div
            ref={ref} data-code-lines tabIndex={0} onScroll={onScroll}
            onKeyDown={onOut ? (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onOut(); } } : undefined}
            style={{ ...typeface.mono, minHeight: 0, overflow: 'auto', background: tones.panel, color: tones.text, borderRadius: 6, padding: '4px 0' }}
        >
            {stuck.length > 0 && <StickyHeader env={env} lines={stuck} aria={stickyAria} onJump={onJump} />}
            <div style={{ position: 'relative', height: virtual ? total * ROW_PX : undefined, minWidth: 'max-content' }}>
                {layout.rows.slice(from, to).map((row, i) => {
                    const r = from + i;
                    if ('lens' in row) {
                        const at = layout.lineAtRow(r), l = lens?.get(at);
                        if (!l) return null;
                        const indent = /^\s*/.exec(lines[at - firstLine] ?? '')?.[0] ?? '';
                        return <LensRow key={`lens:${row.lens}`} env={env} line={at} lens={l} style={placed(r)} indent={indent} />;
                    }
                    return (
                        <SourceRow
                            key={row.line} env={env} line={row.line} style={placed(r)}
                            reading={!!onReadingLine && row.line === readRow}
                            onPick={onPickLine ? () => onPickLine(row.line) : undefined}
                        />
                    );
                })}
            </div>
        </div>
    );
}
