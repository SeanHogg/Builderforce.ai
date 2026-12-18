import {
  LATE_WRITE_RECHECK_MS,
  invalidateCached,
  invalidateCachedStrict,
  invalidateCachedStrictInBackground,
  type CacheEnv,
} from './readThroughCache';

/**
 * Drop `key` for a thing that is GONE (its row was deleted): now, then again {@link LATE_WRITE_RECHECK_MS}
 * later in the background. A read that loaded before the delete committed can write the old value back just
 * after the first drop, and would otherwise be served for the whole TTL. The double delete a revoke does,
 * for a delete. The ONE spelling of it: every "after delete" invalidator calls this with its own key.
 *
 * Its own module (not inside readThroughCache) on purpose: it goes through readThroughCache's EXPORTS, so a
 * test that mocks `invalidateCached` / `invalidateCachedStrictInBackground` still sees both drops.
 */
export async function invalidateCachedAfterDelete(env: CacheEnv, key: string): Promise<void> {
  await invalidateCached(env, key);
  invalidateCachedStrictInBackground(env, key, LATE_WRITE_RECHECK_MS);
}

/**
 * {@link invalidateCachedAfterDelete} for a REVOKE whose correctness hangs on the drop (a removed member,
 * a suspended user): the first delete is strict — it THROWS when KV refuses it, so the caller learns the
 * revoke did not bite — and the late-write recheck follows in the background.
 */
export async function invalidateCachedStrictAfterRevoke(env: CacheEnv, key: string): Promise<void> {
  await invalidateCachedStrict(env, key);
  invalidateCachedStrictInBackground(env, key, LATE_WRITE_RECHECK_MS);
}
