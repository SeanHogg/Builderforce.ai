/**
 * What is third-party inside a published package of ours that carries no THIRD_PARTY_NOTICES. Such a package was built
 * somewhere else, so this bundle's metafile can't see into it: a table entry has to say it, or the build fails. The entry is
 * not read once the package brings its own notices.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { OWN_CONTENTS } from './ownPackageContents.mjs';
import { suppliedNotice, tidy } from './packageNotices.mjs';

const TABLE = 'OWN_CONTENTS in scripts/lib/ownPackageContents.mjs';

/** The notice of a contained part whose texts the package itself ships (`files`). */
function shippedNotice({ name, version, url, files }, dir) {
  return { notice: { name, version, url, remarks: [], texts: files.map((file) => tidy(readFileSync(join(dir, file), 'utf8'))) }, problems: [] };
}

/**
 * @param {string} dir  Where the package is installed.
 * @param {object} read  What the bundle showed (`bundleContents`).
 * @param {string[]} read.unmapped      Packages with a bundled file that has no source map.
 * @param {string[]} read.unrecognised  `<package>: <source>` for each source outside its package that nobody has read.
 * @param {typeof OWN_CONTENTS} [contents]
 */
export function ownContents(dir, { unmapped, unrecognised }, contents = OWN_CONTENTS) {
  const { name, version } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const label = `${name} ${version}`;
  const entries = contents.filter((entry) => entry.name === name);
  const entry = entries.find((candidate) => candidate.version === undefined || candidate.version === version);
  if (!entry) {
    const known = entries.map((candidate) => candidate.version).join(' and ');
    return { notices: [], problems: [`${label} carries no THIRD_PARTY_NOTICES, and ${TABLE} ${known ? `was read for ${known}: look again` : 'does not say what is inside it'}`] };
  }
  if (entry.nothing) {
    // Without a version the package's source maps are the evidence, on every build.
    const unproven = entry.version === undefined && (unmapped.includes(name) || unrecognised.some((source) => source.startsWith(`${name}: `)));
    return { notices: [], problems: unproven ? [`${label}: ${TABLE} says nothing third-party is inside, and its source maps no longer show that`] : [] };
  }
  const results = entry.inside.map((part) => (part.files ? shippedNotice(part, dir) : suppliedNotice(part)));
  return { notices: results.map(({ notice }) => notice), problems: results.flatMap(({ problems }) => problems) };
}
