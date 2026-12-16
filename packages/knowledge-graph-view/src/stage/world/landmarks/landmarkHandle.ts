/**
 * A landmark's interaction tag (WP-H's badge, hover rim, action bar and halo find it on the landmark group's `userData`):
 * keyed by the shell place row it opens, so selecting it and its Open go through the shell's `openPlace`. A landmark
 * shared by several rows (the launch pad for Launch and the tour) is named for all of them and opens the first.
 * The sources mast is highlighted (a stage halo) while an agent reads there.
 */

import type { WorkspaceSiteValue } from '../hq/siteContext';
import { placeActions } from '../hq/siteContext';
import { placeHandle } from '../hq/hqLayout';
import type { LandmarkAnchor } from './landmarkSites';

export function landmarkHandle(anchor: LandmarkAnchor, busy: boolean, site: Pick<WorkspaceSiteValue, 'run' | 'placeAction'> | null): ReturnType<typeof placeHandle> {
    const row = anchor.rows[0]!;
    const running = anchor.rows.some((r) => site?.run?.[r.id] === 'running');
    const actions = placeActions(site, row.id);
    return placeHandle(row, running || undefined, {
        name: anchor.rows.map((r) => r.title).join(' · '),
        ...(anchor.kind === 'sources' && busy ? { highlight: true } : {}),
        ...(actions ? { actions } : {}),
    });
}
