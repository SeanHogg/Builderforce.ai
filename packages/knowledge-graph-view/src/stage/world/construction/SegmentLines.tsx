/**
 * The construction scenery's ONE line-set component: every item writes its segments (`write`, a module-level segment
 * builder from `dashed.ts`) into one buffer, drawn as one dashed or solid `LineSegments` (`useLineSet`), disposed with it.
 * The plots, the scaffolds, the changed outlines and the far districts are each one of these.
 */

import { useMemo } from 'react';
import { useLineSet } from './dashed';

export interface SegmentLinesProps<T> {
    items: readonly T[];
    /** Appends one item's segments (xyz pairs, mockup units) to `out`. Module-level, so it never rebuilds the set. */
    write: (item: T, out: number[]) => void;
    color: string;
    /** Dash length; 0 = solid. */
    dash: number;
    name: string;
}

export function SegmentLines<T>({ items, write, color, dash, name }: SegmentLinesProps<T>) {
    const points = useMemo(() => {
        const out: number[] = [];
        for (const item of items) write(item, out);
        return out;
    }, [items, write]);
    const lines = useLineSet(points, color, dash, name);
    return lines ? <primitive object={lines} dispose={null} /> : null;
}
