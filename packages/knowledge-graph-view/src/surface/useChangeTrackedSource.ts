/**
 * A fix applied from here leaves the review behind until it is updated (the design prototype's `touched()`). Every apply goes through the source's ONE
 * `applyFix` port (the fix flow, the Patterns card's bulk apply, a restructure's Apply is that same flow), so the source is wrapped ONCE here: a successful
 * apply adds the files it changed to the root's changed-since-review set (`useChangedSinceReview.ts`). The wrapper inherits every other member of the
 * source through its prototype, so a host's methods keep their `this`.
 */

import { useMemo, useRef, type MutableRefObject } from 'react';
import type { KnowledgeGraphSource } from '../types';
import { markChanged } from './useChangedSinceReview';

export interface ChangeTrackedSource {
    source: KnowledgeGraphSource;
    /** The root the view has open: the apply is recorded against it (set by the caller once the graph hook knows it). */
    rootRef: MutableRefObject<string | null>;
}

export function trackApplies(source: KnowledgeGraphSource, root: () => string | null): KnowledgeGraphSource {
    const apply = source.applyFix;
    if (!apply) return source;
    return Object.create(source, {
        applyFix: {
            enumerable: true,
            value: async (finding: Parameters<NonNullable<KnowledgeGraphSource['applyFix']>>[0]) => {
                const applied = await apply.call(source, finding);
                markChanged(root(), applied.changed);
                return applied;
            },
        },
    }) as KnowledgeGraphSource;
}

export function useChangeTrackedSource(source: KnowledgeGraphSource): ChangeTrackedSource {
    const rootRef = useRef<string | null>(null);
    const tracked = useMemo(() => trackApplies(source, () => rootRef.current), [source]);
    return { source: tracked, rootRef };
}
