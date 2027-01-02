/**
 * The graph's rig: stage3d's ONE `useStageRig`, bound to this view's cache key (its zoom-step fields, what people moved) and to the surface's
 * zoom registry (`usePanZoomRegistration`). `homeKeyOf` and `panZoomOf` are the shared ones, re-exported for the tests.
 */

import { useContext, type RefObject } from 'react';
import { homeKeyOf, panZoomOf, useStageRig } from '@builderforce/stage3d/stage';
import type { RigController } from '@builderforce/stage3d/kit';
import { usePanZoomRegistration } from '../../surface/zoom';
import { viewKeyOf, ZOOM_STEP_FIELDS } from '../../compute/tasks/placement/request';
import type { Placement } from '../types';
import { WorkspaceSiteContext } from '../world/hq/siteContext';

export { homeKeyOf, panZoomOf };

export function useRig(placement: Placement | null, width: number, height: number, reducedMotion: boolean, box: RefObject<HTMLElement | null>, onSettle: () => void, wheelStep?: (dir: 1 | -1) => void, subject?: string): RigController {
    // A layout that is read after the city was drawn is framed like it was there from the start; one made in Build leaves the camera alone.
    const mayReframe = !useContext(WorkspaceSiteContext)?.build?.tool;
    return useStageRig({ placement, width, height, reducedMotion, box, onSettle, wheelStep, subject, viewKeyOf, mayReframe, zoomStepFields: ZOOM_STEP_FIELDS, usePanZoom: usePanZoomRegistration });
}
