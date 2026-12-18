/**
 * The PR-open claim's owner token against REAL Postgres (PGlite), with every take forced into ONE millisecond.
 *
 * `takeTaskPrClaim` stamps `pr_opening_at` with a token that `releaseTaskPrClaim` matches by equality. Two takes in the
 * same millisecond used to get identical tokens, so a dead owner's release freed the claim of whoever retook it
 * (Release run 50332291285). The statements here are the ones the application issues.
 */
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));
vi.setConfig({ hookTimeout: 60_000, testTimeout: 60_000 });

import { releaseTaskPrClaim, takeTaskPrClaim, PR_CLAIM_STALE_MS } from './openTaskPullRequest';

let pg: PGlite;
let db: Db;
const TENANT = 1;

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(`CREATE TABLE tasks (
    id serial PRIMARY KEY, tenant_id integer NOT NULL, pr_opening_at timestamp, github_pr_url varchar(500),
    github_pr_number integer, git_branch varchar(255), updated_at timestamp
  );`);
  db = drizzle(pg) as unknown as Db;
});
afterAll(async () => { await pg.close(); });

beforeEach(async () => {
  await pg.exec('TRUNCATE tasks RESTART IDENTITY');
  await pg.exec(`INSERT INTO tasks (tenant_id) VALUES (${TENANT})`);
  // Every take below lands in this one millisecond (`new Date()` and `Date.now()` alike); timers stay real for PGlite.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(Date.now());
});
afterEach(() => { vi.useRealTimers(); });

const claimAge = (ms: number) => pg.exec(`UPDATE tasks SET pr_opening_at = now() - interval '${ms} milliseconds' WHERE id = 1`);
const claimOf = async () => (await pg.query<{ pr_opening_at: Date | null }>('SELECT pr_opening_at FROM tasks WHERE id = 1')).rows[0]!.pr_opening_at;

describe('the PR-open claim token', () => {
  it('regression: a retake in the same millisecond gets a distinct token, and the dead owner\'s release leaves it standing', async () => {
    const first = await takeTaskPrClaim(db, TENANT, 1);
    await claimAge(PR_CLAIM_STALE_MS + 60_000);
    const second = await takeTaskPrClaim(db, TENANT, 1);
    expect(second).toMatchObject({ claimed: true, retook: true });
    expect(second.at.getTime()).toBeGreaterThan(first.at.getTime());

    await releaseTaskPrClaim(db, TENANT, 1, first.at); // the dead first owner finally fails
    expect(await claimOf()).not.toBeNull();

    await releaseTaskPrClaim(db, TENANT, 1, second.at); // the token round-trips the column exactly
    expect(await claimOf()).toBeNull();
  });

  it('regression: a release then a fresh take in the same millisecond cannot be freed by the earlier token', async () => {
    const first = await takeTaskPrClaim(db, TENANT, 1);
    await releaseTaskPrClaim(db, TENANT, 1, first.at);
    const second = await takeTaskPrClaim(db, TENANT, 1);
    expect(second).toMatchObject({ claimed: true, retook: false });
    expect(second.at.getTime()).not.toBe(first.at.getTime());

    await releaseTaskPrClaim(db, TENANT, 1, first.at); // a duplicate release of the earlier claim
    expect(await claimOf()).not.toBeNull();
  });
});
