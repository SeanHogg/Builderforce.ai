/**
 * esbuild plugin: fails a `<script>` bundle whose third-party code is not covered. What was bundled comes from
 * esbuild's metafile (tsup always asks for it), so a new dependency cannot ship without its licence.
 */
import { bundledPackages, packagesWithoutNotice } from '../../../scripts/lib/bundledPackages.mjs';
import { noticesProblem, readNotices } from './license-banner.mjs';

/**
 * What is wrong with a bundle that contains `packages`.
 *
 * @param {{ entryName: string, declared: boolean, packages: Map<string, string | null>, notices: string }} bundle
 *   `declared`: the entry is in THIRD_PARTY_BUNDLES, so its banner names the notices.
 */
export function thirdPartyProblems({ entryName, declared, packages, notices }) {
  const names = [...packages.keys()];
  const problems = packagesWithoutNotice(packages, notices).map((name) => `${entryName}: bundles ${name}, which has no section in THIRD_PARTY_NOTICES`);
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
      build.onEnd(({ metafile, errors }) => {
        if (errors.length > 0) return undefined;
        if (!metafile) return { errors: [{ text: `${entryName}: no metafile, so its third-party code cannot be checked` }] };
        const packages = bundledPackages(metafile, build.initialOptions.absWorkingDir ?? process.cwd());
        return { errors: thirdPartyProblems({ entryName, declared, packages, notices: readNotices(root) }).map((text) => ({ text })) };
      });
    },
  };
}
