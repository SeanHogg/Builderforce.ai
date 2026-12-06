/** Types for `migrationTracks.mjs`: THE migration tracks, one per Postgres database the API writes. */
/** A type alias, not an interface: it must be assignable to `bootstrapLedgerTracks`'s index-signature `LedgerTrack`. */
export type MigrationTrack = {
  name: 'primary' | 'transactional' | 'apps';
  /** How the guards name the track in their findings. */
  label: string;
  /** The runner flag that selects it (null: the primary, selected by no flag). */
  flag: string | null;
  /** The environment variable holding its database URL. */
  env: string;
  /** Its migrations directory, relative to `api/`. */
  dir: string;
  /** Split out of the primary database. */
  sibling: boolean;
  /** Skipped (not applied to the primary) when its URL is unbound. */
  optional: boolean;
};
export const MIGRATION_TRACKS: readonly MigrationTrack[];
export function trackForArgv(argv: readonly string[]): MigrationTrack;
export const SIBLING_TRACKS: readonly MigrationTrack[];
