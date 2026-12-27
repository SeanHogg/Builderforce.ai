/** How the notice tables (`noticeChoices.mjs`, `noticeContained.mjs`) name where a text comes from. */

/** A file of a GitHub repository. `ref` is a tag or a commit, never a branch: the file behind a branch moves. */
export const raw = (repository, ref, path) => `https://github.com/${repository}/blob/${ref}/${path}`;

/** The standard Apache text, for code whose own repository or manifest names the licence. */
export const APACHE_TEXT = { file: 'apache-2.0.txt', url: 'https://www.apache.org/licenses/LICENSE-2.0.txt', sha256: 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30' };

/** A package whose texts were taken from what it published: `[noticeTexts file, sha256, path in the package]` each. */
export function published(name, version, texts, remark) {
  return { name, version, remark, texts: texts.map(([file, sha256, path]) => ({ file, url: `https://unpkg.com/${name}@${version}/${path}`, sha256 })) };
}

/** The parts read in one version of a package, as entries for CONTAINED. */
export const within = (name, version, parts) => parts.map((part) => ({ ...part, inside: { name, version } }));
