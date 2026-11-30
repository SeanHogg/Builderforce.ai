/**
 * Where the Synapse desktop installers are: THE desktop download (Spawn is a project type
 * inside Synapse, not a separate app). `GET /api/spawn/downloads` answers with this; every
 * download button on the site reads that one route.
 *
 * The repo, the tag rule and the release-list parser live in `@builderforce/desktop-installers`
 * so the frontend and this route share one contract. This file keeps the part that is the
 * api's: the GitHub read and the cache. A repo's releases may carry only headless binaries
 * (`bfi-*`, `bf-context-*`), so the parser picks the newest published, non-prerelease `v*`
 * release that actually contains an installer. Cached for ten minutes: a release is
 * published a few times a month, and the GitHub read is rate-limited.
 */
import { SYNAPSE_REPO, pickDesktopInstallers, type DesktopInstallers } from '@builderforce/desktop-installers';
import type { Env } from '../../env';
import { getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { fetchPublicReleases } from '../../infrastructure/github/publicReleases';

export { pickDesktopInstallers };
export type { DesktopInstallers };

export async function synapseInstallers(env: Env, fetchFn: typeof fetch = fetch): Promise<DesktopInstallers> {
  return getOrSetCached(env, 'desktop:installers', async () => pickDesktopInstallers(await fetchPublicReleases(SYNAPSE_REPO, fetchFn)), {
    kvTtlSeconds: 600,
    l1TtlMs: 60_000,
  });
}
