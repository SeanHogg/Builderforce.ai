/**
 * The files of a GitHub repository tarball, as they stream: the ONE gunzip + untar + archive-root strip every cloud reader
 * of a tarball shares (the repo map's graph build, the code-health side tree).
 */

import { readTarEntries, type TarEntry } from './tarStream';

/** `owner-repo-abc1234/src/a.ts` -> `src/a.ts` (GitHub roots every entry in one directory). */
export function stripArchiveRoot(path: string): string {
  const slash = path.indexOf('/');
  return slash < 0 ? '' : path.slice(slash + 1);
}

/** Every regular file of a gzip'd tarball, its path relative to the repository root; `entry.read()` gives its bytes. */
export async function* tarballFiles(gzipped: ReadableStream<Uint8Array>): AsyncGenerator<TarEntry> {
  const tar = gzipped.pipeThrough(new DecompressionStream('gzip'));
  for await (const entry of readTarEntries(tar)) {
    if (entry.type !== 'file') continue;
    const path = stripArchiveRoot(entry.path);
    if (path) yield { ...entry, path };
  }
}
