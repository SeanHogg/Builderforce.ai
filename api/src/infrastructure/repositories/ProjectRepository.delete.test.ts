/**
 * Security review LOW-3 + SEC-G022: a project delete hands the cascade the project's OWN tenant, the
 * Worker env, and the site's hosts read BEFORE the delete (on an unsplit database the FK takes the
 * site rows with the project), so the cascade drops the published verdict and the host lookups —
 * the delete path no longer depends on the storage purge's `plan` having succeeded.
 */
import { describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../database/connection';
import type { Env } from '../../env';
import { asProjectId } from '../../domain/shared/types';
import { projects, projectSites } from '../database/schema';

const h = vi.hoisted(() => ({ cascadeProjectDelete: vi.fn(async (..._a: unknown[]) => undefined) }));
vi.mock('../../application/shared/siblingCascade', () => ({ cascadeProjectDelete: h.cascadeProjectDelete }));

import { ProjectRepository } from './ProjectRepository';

const PROJECT_ROW = { id: 41, tenantId: 9, key: 'P41', name: 'p', status: 'active', createdAt: new Date(), updatedAt: new Date() };
const HOSTS = [{ subdomain: 'p41', customDomain: 'p41.example.com' }];

describe('ProjectRepository.delete', () => {
  it('regression: reads the site hosts before the delete, then cascades with the project\'s tenant and those hosts', async () => {
    h.cascadeProjectDelete.mockClear();
    const db = fakeDb([[PROJECT_ROW], HOSTS, [{ tenantId: 9 }]]);
    await new ProjectRepository(db as unknown as Db).delete(asProjectId(41));

    // The project (its tenant), then its site's hosts, then the tenant-scoped delete.
    expect(db.calls.map((c) => c.kind)).toEqual(['select', 'select', 'delete']);
    expect(db.calls[2]!.args[0]).toBe(projects);
    expect(db.calls[2]!.chain).toContain('returning');
    expect(h.cascadeProjectDelete).toHaveBeenCalledWith(db, undefined, 9, [41], HOSTS);
  });

  it('regression: the read before the delete selects the site\'s host columns', async () => {
    const db = fakeDb([[PROJECT_ROW], [], [{ tenantId: 9 }]]);
    await new ProjectRepository(db as unknown as Db).delete(asProjectId(41));
    const columns = db.calls[1]!.args[0] as Record<string, unknown>;
    expect(columns.subdomain).toBe(projectSites.subdomain);
    expect(columns.customDomain).toBe(projectSites.customDomain);
  });

  it('regression: cascades with the env the repository was built with, so the cache drops reach KV', async () => {
    h.cascadeProjectDelete.mockClear();
    const db = fakeDb([[{ ...PROJECT_ROW, id: 43 }], [], [{ tenantId: 9 }]]);
    const env = { AUTH_CACHE_KV: { marker: 'kv' } } as unknown as Env;
    await new ProjectRepository(db as unknown as Db, env).delete(asProjectId(43));
    expect(h.cascadeProjectDelete).toHaveBeenCalledWith(db, env, 9, [43], []);
  });

  it('reads nothing more and cascades nothing when the project does not exist', async () => {
    h.cascadeProjectDelete.mockClear();
    const db = fakeDb([[]]);
    await new ProjectRepository(db as unknown as Db).delete(asProjectId(42));
    expect(db.calls).toHaveLength(1);
    expect(h.cascadeProjectDelete).not.toHaveBeenCalled();
  });
});
