/**
 * Static wiring checks for Zero-cost platform F1b: the pieces that only exist as lines in the
 * composition root and the retention pass cannot be exercised without booting the Worker, so the
 * source is read.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (rel: string): string => readFileSync(fileURLToPath(new URL(rel, import.meta.url).href), 'utf8');
const index = read('./index.ts');
const buildApp = read('./composition/buildApp.ts');
const middleware = read('./composition/appMiddleware.ts');

describe('regression: the storage cap guard is mounted in the composition root', () => {
  it('calls mountStorageCapGuard(app, db) exactly once', () => {
    expect(middleware.match(/mountStorageCapGuard\(app, db\)/g)).toHaveLength(1);
    expect(middleware).toMatch(/import \{ mountStorageCapGuard \} from '\.\.\/presentation\/middleware\/storageCapGuard'/);
  });

  it('mounts it after the emulation middleware (the emulated tenant is resolved) and before any router', () => {
    const emulation = middleware.indexOf(`app.use('/api/*', emulationMiddleware`);
    const guard = middleware.indexOf('mountStorageCapGuard(app, db)');
    expect(emulation).toBeGreaterThan(-1);
    expect(guard).toBeGreaterThan(emulation);
    // The middleware stack is applied before any route group (a statement, not the comments that mention it).
    expect(middleware).not.toMatch(/^\s+app\.route\(/m);
    expect(buildApp.indexOf('mountAppMiddleware(app')).toBeGreaterThan(-1);
    expect(buildApp.indexOf('mountAppMiddleware(app')).toBeLessThan(buildApp.indexOf('of ROUTE_MOUNT_GROUPS'));
  });

  it('is not repeated per route: no router imports the guard', () => {
    for (const router of ['./presentation/routes/creationSessionRoutes.ts', './presentation/routes/brainRoutes.ts']) {
      expect(read(router)).not.toMatch(/storageCapGuard|mountStorageCapGuard/);
    }
  });
});

describe('regression: Auto\'s rolling window is bound at worker start', () => {
  it('binds the rate-limiter-backed port once, at module load, beside the other ports', () => {
    expect(index.match(/bindAutoWindow\(tenantWindowAutoPort\)/g)).toHaveLength(1);
    const bound = index.indexOf('bindAutoWindow(tenantWindowAutoPort)');
    expect(bound).toBeGreaterThan(index.indexOf('configureRouteReplay(inProcessRouteReplay)'));
    expect(bound).toBeLessThan(index.indexOf('export async function resolveApp'));
  });
});

describe('regression: the composition root is not evaluated at Worker startup (deploy error 10021)', () => {
  it('the entry loads it with a dynamic import, never a static one', () => {
    expect(index).not.toMatch(/^import [^;]*from '\.\/composition\//m);
    expect(index).toMatch(/await import\('\.\/composition\/buildApp'\)/);
  });
});

describe('regression: chat delete stamps deleted_at and keeps archiving', () => {
  it('archiveChat sets isArchived and deletedAt together', () => {
    expect(read('./application/brain/brainMemory.ts')).toMatch(/set\(\{ isArchived: true, deletedAt: new Date\(\)/);
  });
  it('the chat list hides deleted rows, even in the Archived tab', () => {
    expect(read('./application/brain/brainChats.ts')).toMatch(/isNull\(brainChats\.deletedAt\)/);
  });
  it('the migration is an expand: one nullable column', () => {
    expect(read('../migrations/1388_brain_chats_deleted_at.sql')).toMatch(/ADD COLUMN IF NOT EXISTS deleted_at timestamp;/);
  });
});

describe('regression: soft-deleted rows are purged by the retention pass', () => {
  it('retentionPurge runs the soft-delete purge as a target of its own', () => {
    const purge = read('./application/maintenance/retentionPurge.ts');
    expect(purge).toMatch(/name: 'soft_deleted', run: \(\) => runSoftDeletePurge\(/);
  });
});
