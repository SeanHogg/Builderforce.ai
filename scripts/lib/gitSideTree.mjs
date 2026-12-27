/**
 * The git binding of run-delta's `SideTree` (`{ list(side, dirs), read(side, path) }`) for repo scripts: `before` is the
 * tree at a git ref, `after` is the working tree (tracked and untracked, minus what git ignores). It lists RAW paths and
 * reads and nothing else: which files are candidates, which directories are measured, grouping, counting and the verdict
 * are `@builderforce/agent-tools/run-delta`'s, never a script's.
 *
 * Speed: the before side is read through ONE `git cat-file --batch` process (`./gitCatFileBatch.mjs`) and listed with one
 * `git ls-tree -r` per dir set; the script closes the tree when it is done.
 */

/** Every `''` (the whole tree) means no narrowing; otherwise the dirs are the git pathspecs. */
const pathspecs = (dirs) => (dirs.length === 0 || dirs.includes('') ? ['.'] : dirs);

const names = (out) => out.split('\0').filter(Boolean);

/**
 * @param {object} deps
 * @param {string} deps.base          git ref of the before side
 * @param {(args: string[], opts?: object) => string} deps.git   the shared git wrapper, bound to the repo root
 * @param {(path: string) => Promise<string>} deps.readWorking   reads a working-tree file (repo-relative)
 * @param {() => { read(spec: string): Promise<string | null>, close(): void }} deps.openBlobs   opens the batch reader
 */
export function gitSideTree({ base, git, readWorking, openBlobs }) {
  let blobs;
  return {
    async list(side, dirs) {
      if (side === 'before') return names(git(['ls-tree', '-r', '-z', '--name-only', base, '--', ...pathspecs(dirs)]));
      return names(git(['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...pathspecs(dirs)]));
    },
    async read(side, path) {
      if (side === 'before') return (blobs ??= openBlobs()).read(`${base}:${path}`);
      try {
        return await readWorking(path);
      } catch (error) {
        // Only "the file is not there" (deleted, or listed by git but gone) is absence; any other failure is the scan's.
        if (error?.code === 'ENOENT' || error?.code === 'EISDIR') return null;
        throw error;
      }
    },
    /** Ends the batch process (if one was opened). */
    close() { blobs?.close(); },
  };
}
