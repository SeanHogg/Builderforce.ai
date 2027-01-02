import { useSyncExternalStore } from 'react';
import { clientCacheEpoch, subscribeClientCacheEpoch } from './readThrough';

/**
 * The session the client cache holds answers for. A hook that keeps an answer in its state reads again when this changes,
 * and never shows what it read in another one.
 */
export const useClientCacheEpoch = (): number => useSyncExternalStore(subscribeClientCacheEpoch, clientCacheEpoch, () => 0);
