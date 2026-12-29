/**
 * The BuilderForce Desktop installers, declared once.
 *
 * BuilderForce Desktop is THE desktop download (Roblox games are a project type inside it, not a separate
 * app). The api reads the releases of `SYNAPSE_REPO`, folds them through
 * `pickDesktopInstallers` and answers `GET /api/spawn/downloads` with a
 * `DesktopInstallers`; the frontend's typed client and its one download button read the
 * same shape. Nothing else spells the repo, the tag rule or the asset names.
 */

/** The repository the installers are published from (`owner/name`). */
export const SYNAPSE_REPO = 'SeanHogg/builderforce-inference';
/** Installer releases are tagged `v<version>`; headless-binary releases use other tags. */
export const SYNAPSE_TAG_PREFIX = 'v';

export interface PublicReleaseAsset {
  name: string;
  url: string;
}

/** One published GitHub release, reduced to what the installers need. */
export interface PublicRelease {
  tag: string;
  url: string;
  draft: boolean;
  prerelease: boolean;
  assets: PublicReleaseAsset[];
}

/** The installers of the newest release; a null platform has no installer yet. */
export interface DesktopInstallers {
  /** `2026.10.1`, or null before the first release. */
  version: string | null;
  /** The release page, the fallback when an installer is missing. */
  releaseUrl: string | null;
  windows: string | null;
  macArm: string | null;
  macIntel: string | null;
  /** The Debian/Ubuntu `_amd64.deb`, or null when the release has none. */
  linux: string | null;
}

export const NO_DESKTOP_INSTALLERS: DesktopInstallers = {
  version: null,
  releaseUrl: null,
  windows: null,
  macArm: null,
  macIntel: null,
  linux: null,
};

const WINDOWS_SUFFIXES = ['_x64-setup.exe', '_x64_en-US.msi'];
const MAC_ARM_SUFFIXES = ['_aarch64.dmg'];
const MAC_INTEL_SUFFIXES = ['_x64.dmg'];
const LINUX_SUFFIXES = ['_amd64.deb'];
const INSTALLER_SUFFIXES = [...WINDOWS_SUFFIXES, ...MAC_ARM_SUFFIXES, ...MAC_INTEL_SUFFIXES, ...LINUX_SUFFIXES];

/** The first asset whose name ends with one of `suffixes`, in the order given. */
function assetEndingWith(release: PublicRelease, suffixes: string[]): string | null {
  for (const suffix of suffixes) {
    const asset = release.assets.find((a) => a.name.endsWith(suffix));
    if (asset) return asset.url;
  }
  return null;
}

/**
 * The newest published release that carries installers (`releases` is newest first).
 * Names: `BuilderForce-Desktop_<v>_x64-setup.exe` (`Synapse_<v>_…` before the rename) / `_x64_en-US.msi`, `_aarch64.dmg`,
 * `_x64.dmg`, `_amd64.deb`; the setup .exe is preferred because it installs per user,
 * no admin. Drafts and pre-releases never reach a visitor.
 */
export function pickDesktopInstallers(releases: PublicRelease[]): DesktopInstallers {
  const release = releases.find(
    (r) =>
      r.tag.startsWith(SYNAPSE_TAG_PREFIX) &&
      !r.draft &&
      !r.prerelease &&
      assetEndingWith(r, INSTALLER_SUFFIXES) !== null,
  );
  if (!release) return { ...NO_DESKTOP_INSTALLERS };
  return {
    version: release.tag.slice(SYNAPSE_TAG_PREFIX.length),
    releaseUrl: release.url,
    windows: assetEndingWith(release, WINDOWS_SUFFIXES),
    macArm: assetEndingWith(release, MAC_ARM_SUFFIXES),
    macIntel: assetEndingWith(release, MAC_INTEL_SUFFIXES),
    linux: assetEndingWith(release, LINUX_SUFFIXES),
  };
}
