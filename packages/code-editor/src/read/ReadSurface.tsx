/**
 * The light reader: source lines in a fixed-row, virtualized panel, syntax-light and coloured by the design tokens, with
 * the host's decorations (`types.ts`). It is NOT Monaco: the VS Code webview mounts it without any editor bundle. A
 * following panel reports the reading line and the viewport when they CHANGE (never when a handler is new: a re-run
 * would drop a clicked line or a pinned step).
 */

import { useLayoutEffect, useMemo, useRef } from 'react';
import { CODE_FONT } from '../theme';
import { codeRows, readingLineAt, ROW_PX, scrollTopForLine } from './layout';
import { LensRow, SourceRow, StickyHeader, type RowEnv } from './ReadRows';
import { syntaxLight } from './syntax';
import type { ReadSurfaceProps } from './types';
import { useVirtualRows } from './useVirtualRows';

export function ReadSurface({
    lines, firstLine, lens, scrollLine, onReadingLine, onViewport, sticky, onOut, onPickLine, cursorLine, stickyAria, onJump, style,
    rails, railSpan, gutterGlyph, badges, badgeColumn, callLine, marks, marked, span, renderLens, renderToken,
}: ReadSurfaceProps) {
    const tokens = useMemo(() => syntaxLight(lines), [lines]);
    // Source rows with a lens row above each lens line; every row is ROW_PX, so scrolling works in rows and maps to lines.
    const layout = useMemo(() => codeRows(lines.length, firstLine, lens), [lines.length, firstLine, lens]);
    const total = layout.rows.length;
    const { ref, onScroll, from, to, virtual, scrollTop, viewPx, scrollTo } = useVirtualRows(total, ROW_PX);
    // Only a following panel has a reading line below the top; the anchored layer keeps scrolling lines to the top.
    const lead = onReadingLine ? viewPx : 0;
    // Selection and the journey step both hand a source line; the panel scrolls so that line is the one on show. A LAYOUT
    // effect: the scroll state it sets re-renders in the same commit, so the reading line and viewport the panel reports
    // are the scrolled ones from its first paint, never the unscrolled top for a frame.
    useLayoutEffect(() => {
        if (scrollLine != null) scrollTo(scrollTopForLine(layout.rowOfLine(scrollLine), 0, ROW_PX, lead));
    }, [scrollLine, layout, lead, scrollTo]);
    const reading = layout.lineAtRow(readingLineAt(scrollTop, lead, 0, ROW_PX));
    const reported = useRef<number | null>(null);
    // Layout effects, like the scroll above: a host that follows the panel holds the first reading line and viewport the
    // moment the panel is on screen, not a tick later (the breadcrumb and Follow read them straight after it mounts).
    useLayoutEffect(() => {
        if (reported.current === reading) return;
        reported.current = reading;
        onReadingLine?.(reading);
    }, [reading, onReadingLine]);
    // The lines on screen: the rows the panel's height shows (before it has measured, the rows it renders).
    const viewFirst = layout.lineAtRow(Math.floor(scrollTop / ROW_PX));
    const viewLast = layout.lineAtRow(viewPx > 0 ? Math.ceil((scrollTop + viewPx) / ROW_PX) - 1 : to - 1);
    const viewed = useRef('');
    useLayoutEffect(() => {
        const key = `${viewFirst}:${viewLast}`;
        if (viewed.current === key) return;
        viewed.current = key;
        onViewport?.(viewFirst, viewLast);
    }, [viewFirst, viewLast, onViewport]);
    const stuck = useMemo(() => (sticky ? sticky(viewFirst) : []), [sticky, viewFirst]);

    const last = firstLine + Math.max(lines.length, 1) - 1;
    const readRow = cursorLine ?? reading;
    const env: RowEnv = { tokens, firstLine, gutter: `${String(last).length + 1}ch`, rails, railSpan, gutterGlyph, badges, badgeColumn, callLine, marks, marked, span, lens, renderLens, renderToken };
    const placed = (r: number) => (virtual ? { position: 'absolute' as const, top: r * ROW_PX, left: 0, right: 0 } : {});

    return (
        <div
            ref={ref} data-code-lines tabIndex={0} onScroll={onScroll}
            onKeyDown={onOut ? (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onOut(); } } : undefined}
            style={{ ...CODE_FONT, minHeight: 0, overflow: 'auto', background: 'var(--bf-surface-2)', color: 'var(--bf-text)', borderRadius: 6, padding: '4px 0', ...style }}
        >
            {stuck.length > 0 && <StickyHeader env={env} lines={stuck} aria={stickyAria} onJump={onJump} />}
            <div style={{ position: 'relative', height: virtual ? total * ROW_PX : undefined, minWidth: 'max-content' }}>
                {layout.rows.slice(from, to).map((row, i) => {
                    const r = from + i;
                    if ('lens' in row) {
                        const at = layout.lineAtRow(r), l = lens?.get(at);
                        if (!l) return null;
                        return <LensRow key={`lens:${row.lens}`} env={env} line={at} lens={l} style={placed(r)} indent={/^\s*/.exec(lines[at - firstLine] ?? '')?.[0] ?? ''} />;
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
