/** What people moved of this repository's city, for the worker that places it. The same answer until one of its own parts moves. */

import { useContext, useMemo } from 'react';
import type { CityMoves } from '../../../compute/tasks/placement/request';
import { WorkspaceSiteContext } from '../hq/siteContext';
import { cityMoves } from './layoutRows';

export function useCityMoves(rootId: string): CityMoves | undefined {
    const layout = useContext(WorkspaceSiteContext)?.build?.layout;
    const moved = useMemo(() => cityMoves(layout, rootId), [layout, rootId]);
    // A town or a tree moved too: that lays no building out again.
    const key = JSON.stringify(moved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return useMemo(() => moved, [key]);
}
