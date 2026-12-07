import { defineCloudflareConfig } from '@opennextjs/cloudflare';

/**
 * OpenNext-on-Cloudflare configuration.
 *
 * Deliberately the minimal config: no R2 incremental cache, no D1 tag cache, no queue.
 *
 * Those exist for ISR and `revalidatePath`/`revalidateTag`, and this app uses none of them: no route
 * exports `revalidate`, nothing calls `unstable_cache`, `revalidatePath` or `revalidateTag`, and the
 * only route-level cache is the `next: { revalidate }` hint on the public API `fetch`
 * (`src/lib/publicApi.ts`), which is an optimisation, not a correctness input. Without an incremental
 * cache override OpenNext uses its dummy cache, so that hint simply does not cache on the Worker;
 * each render re-reads the API. Add `r2IncrementalCache` here (plus the R2 bucket binding in
 * wrangler.toml) the day a route needs ISR or that fetch cache matters.
 */
export default defineCloudflareConfig({});
