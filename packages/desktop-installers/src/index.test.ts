import { describe, expect, it } from 'vitest';
import { NO_DESKTOP_INSTALLERS, pickDesktopInstallers, type PublicRelease } from './index';

const release = (tag: string, names: string[], extra: Partial<PublicRelease> = {}): PublicRelease => ({
  tag,
  url: `https://github.com/o/r/releases/tag/${tag}`,
  draft: false,
  prerelease: false,
  assets: names.map((name) => ({ name, url: `https://dl/${tag}/${name}` })),
  ...extra,
});

describe('pickDesktopInstallers', () => {
  it('turns a sample release list into the installers of the newest installer release', () => {
    const picked = pickDesktopInstallers([
      release('bfi-1.0.0', ['bfi-linux-x64']),
      release('v2026.11.2', ['Synapse_2026.11.2_x64-setup.exe', 'Synapse_2026.11.2_aarch64.dmg', 'Synapse_2026.11.2_x64.dmg', 'Synapse_2026.11.2_amd64.deb']),
      release('v2026.11.1', ['Synapse_2026.11.1_x64-setup.exe']),
    ]);
    expect(picked).toEqual({
      version: '2026.11.2',
      releaseUrl: 'https://github.com/o/r/releases/tag/v2026.11.2',
      windows: 'https://dl/v2026.11.2/Synapse_2026.11.2_x64-setup.exe',
      macArm: 'https://dl/v2026.11.2/Synapse_2026.11.2_aarch64.dmg',
      macIntel: 'https://dl/v2026.11.2/Synapse_2026.11.2_x64.dmg',
      linux: 'https://dl/v2026.11.2/Synapse_2026.11.2_amd64.deb',
    });
  });

  it('picks the installers published under the BuilderForce Desktop name', () => {
    const picked = pickDesktopInstallers([
      release('v2', ['BuilderForce-Desktop_2_x64-setup.exe', 'BuilderForce-Desktop_2_aarch64.dmg', 'BuilderForce-Desktop_2_x64.dmg', 'BuilderForce-Desktop_2_amd64.deb']),
      release('v1', ['Synapse_1_x64-setup.exe']),
    ]);
    expect(picked).toEqual({
      version: '2',
      releaseUrl: 'https://github.com/o/r/releases/tag/v2',
      windows: 'https://dl/v2/BuilderForce-Desktop_2_x64-setup.exe',
      macArm: 'https://dl/v2/BuilderForce-Desktop_2_aarch64.dmg',
      macIntel: 'https://dl/v2/BuilderForce-Desktop_2_x64.dmg',
      linux: 'https://dl/v2/BuilderForce-Desktop_2_amd64.deb',
    });
  });

  it('skips drafts, pre-releases and releases without an installer', () => {
    const picked = pickDesktopInstallers([
      release('v3', ['Synapse_3_x64-setup.exe'], { draft: true }),
      release('v2', ['Synapse_2_x64-setup.exe'], { prerelease: true }),
      release('v1.5', ['notes.txt']),
      release('v1', ['Synapse_1_x64-setup.exe']),
    ]);
    expect(picked.version).toBe('1');
  });

  it('prefers the per-user setup .exe over the .msi', () => {
    const picked = pickDesktopInstallers([release('v1', ['Synapse_1_x64_en-US.msi', 'Synapse_1_x64-setup.exe'])]);
    expect(picked.windows).toBe('https://dl/v1/Synapse_1_x64-setup.exe');
  });

  it('answers the empty contract when nothing qualifies', () => {
    expect(pickDesktopInstallers([])).toEqual(NO_DESKTOP_INSTALLERS);
    expect(pickDesktopInstallers([release('bfi-1', ['bfi.zip'])])).toEqual(NO_DESKTOP_INSTALLERS);
  });
});
