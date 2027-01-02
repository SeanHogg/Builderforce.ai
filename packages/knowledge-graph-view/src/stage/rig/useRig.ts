/**
 * The graph's rig: stage3d's ONE `useStageRig`, bound to this view's cache-key zoom-step fields and to the surface's
 * zoom registry (`usePanZoomRegistration`). `homeKeyOf` and `panZoomOf` are the shared ones, re-exported for the tests.
 */

import type { RefObject } from 'react';
import { homeKeyOf, panZoomOf, useStageRig } from '@builderforce/stage3d/stage';
import type { RigController } from '@builderforce/stage3d/kit';
import { usePanZoomRegistration } from '../../surface/zoom';
import { ZOOM_STEP_FIELDS } from '../../compute/tasks/placement/request';
import type { Placement } from '../types';

export { homeKeyOf, panZoomOf };

export function useRig(placement: Placement | null, width: number, height: number, reducedMotion: boolean, box: RefObject<HTMLElement | null>, onSettle: () => void, wheelStep?: (dir: 1 | -1) => void, subject?: string): RigController {
    return useStageRig({ placement, width, height, reducedMotion, box, onSettle, wheelStep, subject, zoomStepFields: ZOOM_STEP_FIELDS, usePanZoom: usePanZoomRegistration });
}
