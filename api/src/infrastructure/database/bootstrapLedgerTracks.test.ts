import { describe, it, expect } from 'vitest';
import {
  tracksBuiltByBootstrap,
  assertNoLedgerNameCollisions,
} from '../../../scripts/lib/bootstrapLedgerTracks.mjs';
import { MIGRATION_TRACKS } from '../../../scripts/lib/migrationTracks.mjs';

const P = 'postgresql://local/db';
const names = (env: Record<string, string | undefined>) =>
  tracksBuiltByBootstrap(MIGRATION_TRACKS, env).map((t) => t.name);

describe('tracksBuiltByBootstrap', () => {
  it('records only the primary when no sibling URL is set', () => {
    expect(names({ NEON_DATABASE_URL: P })).toEqual(['primary']);
  });

  it('records only the primary when the sibling URL is empty', () => {
    expect(names({ NEON_DATABASE_URL: P, NEON_TRANSACTIONAL_DATABASE_URL: '' })).toEqual(['primary']);
  });

  it('records only the primary when the sibling URL points at a different database', () => {
    expect(names({ NEON_DATABASE_URL: P, NEON_TRANSACTIONAL_DATABASE_URL: 'postgresql://other/db' })).toEqual(['primary']);
  });

  it('regression: a sibling sharing the primary database is recorded too', () => {
    expect(names({ NEON_DATABASE_URL: P, NEON_TRANSACTIONAL_DATABASE_URL: P })).toEqual(['primary', 'transactional']);
  });

  it('regression: URL comparison trims surrounding whitespace', () => {
    expect(names({ NEON_DATABASE_URL: `  ${P}\n`, NEON_TRANSACTIONAL_DATABASE_URL: ` ${P} ` })).toEqual(['primary', 'transactional']);
  });

  it('excludes the optional apps track when its URL is an empty string', () => {
    expect(names({ NEON_DATABASE_URL: P, NEON_TRANSACTIONAL_DATABASE_URL: P, NEON_APPS_DATABASE_URL: '' })).toEqual(['primary', 'transactional']);
  });

  it('includes the apps track when it shares the primary database', () => {
    expect(names({ NEON_DATABASE_URL: P, NEON_TRANSACTIONAL_DATABASE_URL: P, NEON_APPS_DATABASE_URL: P })).toEqual(['primary', 'transactional', 'apps']);
  });
});

describe('assertNoLedgerNameCollisions', () => {
  it('passes when file names are distinct across tracks', () => {
    expect(() => assertNoLedgerNameCollisions([
      { track: { dir: 'migrations' }, files: ['0001_a.sql'] },
      { track: { dir: 'transactional-migrations' }, files: ['0002_b.sql'] },
    ])).not.toThrow();
  });

  it('throws naming both paths on a shared file name', () => {
    expect(() => assertNoLedgerNameCollisions([
      { track: { dir: 'migrations' }, files: ['0001_a.sql'] },
      { track: { dir: 'transactional-migrations' }, files: ['0001_a.sql'] },
    ])).toThrow(/migrations\/0001_a\.sql.*transactional-migrations\/0001_a\.sql/);
  });
});
