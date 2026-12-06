/**
 * Which migration tracks `bootstrap-db.mjs` must record in the `_migrations` ledger.
 *
 * Bootstrap builds ONE database from the Drizzle schema, at head. Every migration
 * track whose tables live in that database is therefore already applied, so its
 * files are recorded; a track that lives in a DIFFERENT database was not built by
 * bootstrap and its own migrations must still run.
 *
 *   primary  — always (bootstrap connects to NEON_DATABASE_URL)
 *   sibling  — only when its `env` URL is set and, trimmed, equals the primary's
 *              (locally one database serves several tracks); unset/empty is skipped
 *              by the runner anyway, a different URL is a separate database.
 *
 * Pure: no fs, no process access — tracks and env are passed in.
 */
export function tracksBuiltByBootstrap(tracks, env) {
  const primary = tracks.find((t) => !t.sibling);
  const primaryUrl = String(env[primary.env] ?? '').trim();
  return tracks.filter((t) => {
    if (t === primary) return true;
    const url = String(env[t.env] ?? '').trim();
    return url !== '' && url === primaryUrl;
  });
}

/**
 * All tracks record into one `_migrations(name)` table keyed by file name, so the
 * same name in two tracks cannot be told apart. Throws naming both paths.
 *
 * @param {{ track: { dir: string }, files: string[] }[]} trackFiles
 */
export function assertNoLedgerNameCollisions(trackFiles) {
  const seen = new Map();
  for (const { track, files } of trackFiles) {
    for (const file of files) {
      const first = seen.get(file);
      if (first) {
        throw new Error(
          `Migration file name "${file}" exists in both ${first}/${file} and ${track.dir}/${file}; ` +
          'the shared _migrations ledger is keyed by file name and cannot tell them apart.',
        );
      }
      seen.set(file, track.dir);
    }
  }
}
