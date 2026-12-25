/**
 * esbuild plugin: fails a bundle whose third-party code is not covered by THIRD_PARTY_NOTICES, and names that file in the
 * banner of a bundle declared to contain some. What was bundled comes from esbuild's metafile (tsup always asks for it),
 * so a new dependency cannot ship without its licence.
 *
 * It cannot see code that a package copied into its own sources. In rrweb 2.1.7 that is smoothscroll, parse-srcset,
 * postcss-pseudo-classes, a Sentry helper and a function traced to mark.js, which have sections because someone read the sources. The version check
 * makes every rrweb upgrade ask for that again.
 */
import { bundleContents, noticedVersions, packagesWithoutNotice } from '../../../scripts/lib/bundledPackages.mjs';
import { THIRD_PARTY_BANNER, noticesProblem, readNotices } from './license-banner.mjs';

/** Packages whose files have no source map to look inside, and why that hides nothing. */
export const WITHOUT_SOURCE_MAP = {
  '@xstate/fsm': 'compiled file by file; its one file holds its own code and the tslib helpers, which have a section',
  nanoid: 'published as source files, not as a bundle',
  picocolors: 'published as source files, not as a bundle',
  postcss: 'published as source files, not as a bundle',
};

/** Sources that a map places outside its package although they are the package's own, and why (`<package>: <source>`). */
export const OWN_SOURCES = {
  'base64-arraybuffer: ../../src/index.ts': 'its own src/index.ts, one level too high in the published map',
};

/**
 * What is wrong with a bundle that contains `packages`.
 *
 * Only a `direct` package is held to the version in its section. rrweb 2.1.7 embeds the rrweb-snapshot, rrdom,
 * @rrweb/utils and @rrweb/types it was built with, while our lockfile installs 2.2.2 of those: their installed version
 * says nothing about what is in the bundle.
 *
 * @param {{ entryName: string, declared: boolean, packages: Map<string, string | null>, direct?: Map<string, string | null>, unmapped?: string[], unrecognised?: string[], notices: string }} bundle
 *   `declared`: the entry is in THIRD_PARTY_BUNDLES, so its banner names the notices.
 */
export function thirdPartyProblems({ entryName, declared, packages, direct = new Map(), unmapped = [], unrecognised = [], notices }) {
  const names = [...packages.keys()];
  const problems = packagesWithoutNotice(packages, notices).map((name) => `${entryName}: bundles ${name}, which has no section in THIRD_PARTY_NOTICES`);
  const noticed = noticedVersions(notices);
  for (const [name, version] of direct) {
    if (noticed.has(name) && noticed.get(name) !== version) {
      problems.push(`${entryName}: bundles ${name} ${version}, but THIRD_PARTY_NOTICES is for ${noticed.get(name)}; take the licences again, also of code copied into its sources`);
    }
  }
  for (const name of unmapped) {
    if (!Object.hasOwn(WITHOUT_SOURCE_MAP, name)) problems.push(`${entryName}: ${name} has no source map that names its sources, so what it contains is unknown; read it, then add it to WITHOUT_SOURCE_MAP`);
  }
  for (const source of unrecognised) {
    if (!Object.hasOwn(OWN_SOURCES, source)) problems.push(`${entryName}: cannot tell which package the source "${source}" is from; teach bundledPackages.mjs the path, or add it to OWN_SOURCES`);
  }
  if (names.length > 0 && !declared) problems.push(`${entryName}: bundles ${names.join(', ')}; add it to THIRD_PARTY_BUNDLES`);
  if (names.length === 0 && declared) problems.push(`${entryName}: is in THIRD_PARTY_BUNDLES but bundles no third-party code`);
  const changed = noticesProblem(notices);
  return changed ? [...problems, changed] : problems;
}

/** @param {{ root: string, entryName: string, declared: boolean }} options  `root`: the package directory. */
export function thirdPartyNotices({ root, entryName, declared }) {
  return {
    name: 'third-party-notices',
    setup(build) {
      if (declared) build.initialOptions.banner = { ...build.initialOptions.banner, js: THIRD_PARTY_BANNER };
      build.onEnd(({ metafile, errors }) => {
        if (errors.length > 0) return undefined;
        if (!metafile) return { errors: [{ text: `${entryName}: no metafile, so its third-party code cannot be checked` }] };
        const contents = bundleContents(metafile, build.initialOptions.absWorkingDir ?? process.cwd());
        console.log(`third-party code in ${entryName}: ${[...contents.packages.keys()].join(', ') || 'none'}`);
        return { errors: thirdPartyProblems({ entryName, declared, ...contents, notices: readNotices(root) }).map((text) => ({ text })) };
      });
    },
  };
}
