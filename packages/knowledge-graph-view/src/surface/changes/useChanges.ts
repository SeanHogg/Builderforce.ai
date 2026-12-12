/**
 * The root's one call for the working-changes feature: the Changes surface (`useChangesSurface`, read by the chip and the auto-open) and what the Changes sheet reads
 * through `ChangesPanelContext`. Both are null with no port, so a host that hands none gets no chip and no sheet.
 */

import { useMemo } from 'react';
import type { ReviewRequest, ReviewTarget } from '../../types';
import { updateReviewOf } from '../reviewRunAction';
import type { ChangesPanelData } from './changesContext';
import { useChangesSurface, type ChangesSurface, type ChangesSurfaceInput } from './useChangesSurface';
import type { WorkingChangesPort } from './types';

export interface ChangesInput extends ChangesSurfaceInput {
    /** The graph has a review, so "the answers were read before these edits" is true. */
    reviewed: boolean;
    /** The view's review run: the sheet's update button starts it (absent when the host cannot review). */
    review: { available: boolean; start(req: ReviewRequest, opts?: { autoConfirm?: boolean }): void };
    targets: readonly Pick<ReviewTarget, 'id'>[];
    /** The camera on show is a stage camera (the only ones that paint). */
    stageCamera: boolean;
}

export interface ChangesWiring {
    surface: ChangesSurface | null;
    panel: ChangesPanelData | null;
}

export function useChanges(port: WorkingChangesPort | undefined, { reviewed, review, targets, stageCamera, ...input }: ChangesInput): ChangesWiring {
    const surface = useChangesSurface(port, input);
    const set = surface?.set ?? null;
    const rootId = input.rootId;
    // Stable across renders (the review run's `start` and the targets are), so the context value does not churn.
    const { available, start } = review;
    const onUpdateReview = useMemo(() => updateReviewOf({ available, start }, rootId, targets), [available, start, rootId, targets]);
    const lights = input.comparing ? 'comparing' : stageCamera ? 'lit' : 'needStage';
    const panel = useMemo<ChangesPanelData | null>(
        () => (port ? { port, set, rootId, reviewed, lights, onUpdateReview } : null),
        [port, set, rootId, reviewed, lights, onUpdateReview],
    );
    return { surface, panel };
}
