/**
 * The published subpaths, derived from the source package's `exports` so there is no second list.
 * Test helpers (`*.test-util.ts`) stay private.
 *
 * @param {Record<string, string>} exports The `exports` of `packages/agent-tools/package.json`.
 * @returns {{ subpath: string, target: string, name: string }[]} `name` is the file's base name in `dist`.
 */
export function publishedEntries(exports) {
  return Object.entries(exports)
    .filter(([, target]) => !target.includes('.test-util.'))
    .map(([subpath, target]) => ({
      subpath,
      target,
      name: subpath === '.' ? 'index' : subpath.slice(2).replaceAll('/', '__'),
    }));
}
