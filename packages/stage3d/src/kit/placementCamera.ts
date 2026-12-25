import type { Placement } from './types';

/** The camera a placement was built for (its cache key's camera field, the second); '' for none. */
export const placementCamera = (p: Pick<Placement, 'cacheKey'>): string => p.cacheKey.split('|')[1] ?? '';
