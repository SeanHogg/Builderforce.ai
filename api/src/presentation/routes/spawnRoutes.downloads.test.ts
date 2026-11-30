import { describe, expect, it, vi } from 'vitest';
import type { DesktopInstallers } from '@builderforce/desktop-installers';
import type { Db } from '../../infrastructure/database/connection';

// The cache is out of scope here: read straight through to the producer.
vi.mock('../../infrastructure/cache/readThroughCache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/cache/readThroughCache')>()),
  getOrSetCached: async (_env: unknown, _key: string, produce: () => Promise<unknown>) => produce(),
}));
vi.mock('../../infrastructure/github/publicReleases', () => ({
  fetchPublicReleases: vi.fn(async () => [
    {
      tag: 'v2026.11.2',
      url: 'https://github.com/SeanHogg/builderforce-inference/releases/tag/v2026.11.2',
      draft: false,
      prerelease: false,
      assets: [
        { name: 'Synapse_2026.11.2_x64-setup.exe', url: 'https://dl/win.exe' },
        { name: 'Synapse_2026.11.2_aarch64.dmg', url: 'https://dl/arm.dmg' },
        { name: 'Synapse_2026.11.2_x64.dmg', url: 'https://dl/intel.dmg' },
        { name: 'Synapse_2026.11.2_amd64.deb', url: 'https://dl/linux.deb' },
      ],
    },
  ]),
}));

import { createSpawnRoutes } from './spawnRoutes';
import { fetchPublicReleases } from '../../infrastructure/github/publicReleases';

describe('GET /api/spawn/downloads', () => {
  it('regression: answers the desktop-installers contract shape, one link per platform, from the Synapse repo', async () => {
    const res = await createSpawnRoutes({} as Db).request('/downloads', {}, {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as DesktopInstallers;
    expect(body).toEqual({
      version: '2026.11.2',
      releaseUrl: 'https://github.com/SeanHogg/builderforce-inference/releases/tag/v2026.11.2',
      windows: 'https://dl/win.exe',
      macArm: 'https://dl/arm.dmg',
      macIntel: 'https://dl/intel.dmg',
      linux: 'https://dl/linux.deb',
    });
    expect(vi.mocked(fetchPublicReleases).mock.calls[0]?.[0]).toBe('SeanHogg/builderforce-inference');
  });
});
