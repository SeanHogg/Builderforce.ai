/**
 * A landmark's interaction tag (WP-H's badge, hover rim, action bar and halo find it on the landmark group's `userData`):
 * keyed by the shell place row it opens, so selecting it and its Open go through the shell's `openPlace`. A landmark
 * shared by several rows (the launch pad for Launch and the tour) is named for all of them, opens the first and offers an Open chip for each other one.
 * A kind the place registry marks `highlightWhenBusy` (the sources mast) is highlighted (a stage halo) while an agent works there.
 */

import type { WorkspaceSiteValue } from '../hq/siteContext';
import { sharedPlaceHandle } from '../placeHandle';
import { PLACE_REGISTRY, type PlaceEntry } from '../placeRegistry';
import type { LandmarkAnchor } from './landmarkSites';

export function landmarkHandle(anchor: LandmarkAnchor, busy: boolean, site: Pick<WorkspaceSiteValue, 'run' | 'placeAction'> | null): ReturnType<typeof sharedPlaceHandle> {
    const entry: PlaceEntry = PLACE_REGISTRY[anchor.kind];
    return sharedPlaceHandle(anchor.rows, site, entry.highlightWhenBusy && busy ? { highlight: true } : {});
}
