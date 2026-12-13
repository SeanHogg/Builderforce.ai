/**
 * The root's one call for the working-changes feature: the Changes surface (`useChangesSurface`, read by the chip and the auto-open) and what the Changes sheet reads
 * through `ChangesPanelContext`. Both are null with no port, so a host that hands none gets no chip and no sheet. It reads the root, the review run and the review
 * time from the graph state itself, so the root hands over `kg` and the few things only it knows.
 */

import { useMemo } from 'react';
import type { ReviewTarget } from '../../types';
import { isReviewActive } from '../../useReviewRun';
import type { KnowledgeGraphState } from '../../useKnowledgeGraph';
import { updateReviewOf } from '../reviewRunAction';
import type { ChangesPanelData } from './changesContext';
import { useChangesSurface, type ChangesSurface, type ChangesSurfaceInput } from './useChangesSurface';
import type { WorkingChangesPort } from './types';

export interface ChangesInput extends Pick<ChangesSurfaceInput, 'panel' | 'setPanel' | 'comparing'> {
    kg: Pick<KnowledgeGraphState, 'rootId' | 'scopes' | 'review'>;
    targets: readonly Pick<ReviewTarget, 'id'>[];
    /** The camera on show is a stage camera (the only ones that paint). */
    stageCamera: boolean;
    /** The stage fell back to the List (no WebGL, a lost context, a render failure): nothing is painted. */
    stageFallen: boolean;
}

export interface ChangesWiring {
    surface: ChangesSurface | null;
    panel: ChangesPanelData | null;
}

export function useChanges(port: WorkingChangesPort | undefined, { kg, panel, setPanel, comparing, targets, stageCamera, stageFallen }: ChangesInput): ChangesWiring {
    const rootId = kg.rootId;
    const surface = useChangesSurface(port, { rootId, panel, setPanel, reviewActive: isReviewActive(kg.review.state.status), comparing });
    const set = surface?.set ?? null;
    const reviewed = !!kg.scopes.find((s) => s.rootId === rootId)?.lastReviewedAt;
    // Stable across renders (the review run's `start` and the targets are), so the context value does not churn.
    const { available, start } = kg.review;
    const onUpdateReview = useMemo(() => updateReviewOf({ available, start }, rootId, targets), [available, start, rootId, targets]);
    const lights = comparing ? 'comparing' : !stageCamera ? 'needStage' : stageFallen ? 'stageFailed' : 'lit';
    const sheet = useMemo<ChangesPanelData | null>(
        () => (port ? { port, set, rootId, reviewed, lights, onUpdateReview } : null),
        [port, set, rootId, reviewed, lights, onUpdateReview],
    );
    return { surface, panel: sheet };
}
