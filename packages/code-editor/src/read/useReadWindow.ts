/**
 * The read mode's scroll state: the rows (source lines plus a lens row above each lens line), the virtual window over
 * them, the reading line, the lines on screen, and the pinned header's lines. A following panel reports the reading line
 * and the viewport when they CHANGE (never when a handler is new: a re-run would drop a clicked line or a pinned step).
 */

import { useEffect, useMemo, useRef } from 'react';
import { codeRows, readingLineAt, scrollTopForLine } from './layout';
import type { ReadSurfaceProps } from './types';
import { useVirtualRows } from './useVirtualRows';

/** One code row's height (px). */
export const ROW_PX = 18;

export function useReadWindow({ lines, firstLine, lens, scrollLine, onReadingLine, onViewport, sticky }: Pick<ReadSurfaceProps, 'lines' | 'firstLine' | 'lens' | 'scrollLine' | 'onReadingLine' | 'onViewport' | 'sticky'>) {
    // Source rows with a lens row above each lens line; every row is ROW_PX, so scrolling works in rows and maps to lines.
    const layout = useMemo(() => codeRows(lines.length, firstLine, lens), [lines.length, firstLine, lens]);
    const total = layout.rows.length;
    const scroll = useVirtualRows(total, ROW_PX);
    const { scrollTop, viewPx, to, scrollTo } = scroll;
    // Only a following panel has a reading line below the top; the anchored layer keeps scrolling lines to the top.
    const lead = onReadingLine ? viewPx : 0;
    // Selection and the journey step both hand a source line; the panel scrolls so that line is the one on show.
    useEffect(() => {
        if (scrollLine == null) return;
        scrollTo(scrollTopForLine(layout.rowOfLine(scrollLine), 0, ROW_PX, lead));
    }, [scrollLine, layout, lead, scrollTo]);
    const reading = layout.lineAtRow(readingLineAt(scrollTop, lead, 0, ROW_PX));
    const reported = useRef<number | null>(null);
    useEffect(() => {
        if (reported.current === reading) return;
        reported.current = reading;
        onReadingLine?.(reading);
    }, [reading, onReadingLine]);
    // The lines on screen: the rows the panel's height shows (before it has measured, the rows it renders).
    const viewFirst = layout.lineAtRow(Math.floor(scrollTop / ROW_PX));
    const viewLast = layout.lineAtRow(viewPx > 0 ? Math.ceil((scrollTop + viewPx) / ROW_PX) - 1 : to - 1);
    const viewed = useRef('');
    useEffect(() => {
        const key = `${viewFirst}:${viewLast}`;
        if (viewed.current === key) return;
        viewed.current = key;
        onViewport?.(viewFirst, viewLast);
    }, [viewFirst, viewLast, onViewport]);
    const stuck = useMemo(() => (sticky ? sticky(viewFirst) : []), [sticky, viewFirst]);
    return { layout, scroll, reading, stuck };
}
