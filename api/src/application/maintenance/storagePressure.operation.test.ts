import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (rel: string): string => readFileSync(fileURLToPath(new URL(rel, import.meta.url).href), 'utf8');

/** adminRoutes.ts composes the per-area `adminRoutes<Area>.ts` modules; the admin
 *  surface is all of them together (non-test sources only). */
const readAdminRoutes = (): string =>
  readdirSync(fileURLToPath(new URL('../../presentation/routes/', import.meta.url).href))
    .filter((name) => /^adminRoutes[A-Za-z]*\.ts$/.test(name))
    .map((name) => read(`../../presentation/routes/${name}`))
    .join('\n');

describe('regression: the compressed retention purge goes through runOperation', () => {
  const source = read('./storagePressure.ts');

  it('runs `retention` via runOperation with the pressure parameter, so the run is recorded', () => {
    expect(source).toMatch(/runOperation\('retention',[\s\S]{0,200}params: \{ pressure \}/);
  });

  it('no longer calls the purge directly or tags its log line [cron:db-pressure]', () => {
    expect(source).not.toMatch(/runRetentionPurge\(/);
    expect(source).not.toMatch(/\[cron:/);
  });
});

describe('regression: the admin purge_expired action goes through runOperation', () => {
  it('adminRoutes runs `retention` via runOperation and has no cron routes left', () => {
    const routes = readAdminRoutes();
    expect(routes).toMatch(/runOperation\('retention'/);
    expect(routes).not.toMatch(/runRetentionPurge\(/);
    expect(routes).not.toMatch(/router\.(get|post|patch)\('\/cron/);
  });

  it('the release-digest routes run the operation, not the sweep', () => {
    const routes = read('../../presentation/routes/releaseNoteRoutes.ts');
    expect(routes).toMatch(/runOperation\('release-digest'/);
    expect(routes).not.toMatch(/runReleaseDigest\(/);
  });
});
