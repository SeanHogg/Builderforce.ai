import { useCallback, useEffect } from 'react';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useSessionState } from '@/lib/useSessionState';
import { clientCacheEpoch, getOrSetClientCached, invalidateClientCache, readClientCached } from '@/infrastructure/http/readThrough';

/**
 * A tenant-scoped snapshot fetched ONCE behind every surface that shows it.
 *
 * The phone, points and consumption cards each mount several components that need the same
 * facts at the same time; without a shared read-through each would fire its own
 * identical request and they could disagree for a TTL. This is that read-through
 * plus a subscriber set, so a refresh after a write updates every mounted surface
 * together.
 *
 * `use()` returns null until there is a tenant session and a successful fetch, so
 * consumers self-hide rather than take a `canShow` prop. A surface that stands while
 * the session moves to another workspace shows nothing until that workspace's own
 * answer is there.
 */
export interface SharedResourceOptions<T> {
  cacheKey: string;
  ttlMs: number;
  fetcher: () => Promise<T | null>;
}

export interface SharedResourceHandle<T> {
  fetchShared: () => Promise<T | null>;
  invalidate: () => void;
  use: () => { data: T | null; refresh: () => Promise<void> };
}

export function createSharedResource<T>({ cacheKey, ttlMs, fetcher }: SharedResourceOptions<T>): SharedResourceHandle<T> {
  const subscribers = new Set<(value: T | null) => void>();

  const fetchShared = (): Promise<T | null> => {
    const epoch = clientCacheEpoch();
    return getOrSetClientCached(cacheKey, fetcher, { ttlMs })
      .then((data) => {
        // Asked for in a session that is over, it is for whoever asked and for nobody else.
        if (epoch === clientCacheEpoch()) subscribers.forEach((fn) => fn(data));
        return data;
      })
      // A failed read must not pin "unavailable" for a whole TTL — leave the cache
      // alone so the next mount retries.
      .catch(() => null);
  };

  const invalidate = () => invalidateClientCache(cacheKey);

  const cached = (): T | null => readClientCached<T>(cacheKey, ttlMs) ?? null;

  function use() {
    const hasTenant = useOptionalAuth()?.hasTenant ?? false;
    const [held, setHeld] = useSessionState(cached);

    useEffect(() => {
      if (!hasTenant) return;
      let active = true;
      const notify = (data: T | null) => {
        if (active) setHeld(() => data);
      };
      subscribers.add(notify);
      void fetchShared().then(notify);
      return () => { active = false; subscribers.delete(notify); };
    }, [hasTenant, setHeld]);

    const refresh = useCallback(async () => {
      invalidate();
      await fetchShared();
    }, []);

    return { data: hasTenant ? held : null, refresh };
  }

  return { fetchShared, invalidate, use };
}
