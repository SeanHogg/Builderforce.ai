import { describe, it, expect } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import { loadArtifactRow } from './artifacts/artifactStore';
import { findCanvasWidgetByKey } from './canvas/canvasWidgetService';
import { getChallenge } from './challenge/challengeStore';
import { loadCourse } from './learning/learningPaths';
import { myCofounderProfile } from './legal/cofounderMatching';
import { getLegalDocumentFile } from './legal/legalDocumentStore';
import { getMailboxWatch } from './mailbox/mailboxWatch';
import { readOpenTicketPosting } from './marketplace/jobPostings';
import { getSpec } from './prd/specStore';
import { getRealization } from './realization/realizationStore';
import { getSkill } from './skills/tenantSkillService';
import { getManagedAgentHostRequest } from './tenant/managedAgentHostSubscription';
import { getYouTubeUpload } from './youtube/youtubeUploadJobs';
import { deleteConnection, removeDomain } from './auth/enterpriseSso';
import { deleteCalculation } from './finance/scenarioModelling';
import { detach } from './investor/portfolioIntel';
import { deleteEmergencyContact, listDimensions } from './people/peopleInsight';
import { getCanvasWidget } from './canvas/canvasWidgetService';
import { deleteChallenge, listChallenges } from './challenge/challengeStore';
import { deleteRealization, listRealizations } from './realization/realizationStore';
import { companyInTenant } from './companies/companyDirectory';
import { projectHasLiveProof } from './realization/proofSite';
import { listSkills, skillProposedByExecution } from './skills/tenantSkillService';
import { allModules, visibleModules } from './investor/portfolioIntel';

/**
 * regression: these call sites were ported from a hand-written
 * `select/delete … where(scopedToTenant(…))` to `firstInTenant` / `deleteInTenant`.
 * The port must not drop the tenant predicate: the tenant id has to still reach
 * the WHERE clause of the statement, and (for selects) the row cap of 1 stays.
 */
const TENANT = 4242;
const dialect = new PgDialect();

function fakeDb() {
  const seen: { where?: SQL; limit?: number } = {};
  const chain: Record<string, unknown> = {
    select: () => chain,
    delete: () => chain,
    from: () => chain,
    where: (w: SQL) => { seen.where = w; return chain; },
    limit: (n: number) => { seen.limit = n; return Promise.resolve([]); },
    returning: () => Promise.resolve([]),
  };
  return { db: chain as never, seen };
}

function expectTenantScoped(seen: { where?: SQL }) {
  expect(seen.where).toBeDefined();
  const q = dialect.sqlToQuery(seen.where as SQL);
  expect(q.sql).toContain('"tenant_id"');
  expect(q.params).toContain(TENANT);
}

describe('regression: firstInTenant ports keep the tenant predicate and limit(1)', () => {
  const cases: Array<[string, (db: never) => Promise<unknown>]> = [
    ['artifacts.loadArtifactRow', (db) => loadArtifactRow(db, TENANT, 'a')],
    ['canvas.findCanvasWidgetByKey', (db) => findCanvasWidgetByKey(db, TENANT, 'k')],
    ['challenge.getChallenge', (db) => getChallenge(db, TENANT, 'c')],
    ['learning.loadCourse', (db) => loadCourse(db, TENANT, 1)],
    ['legal.myCofounderProfile', (db) => myCofounderProfile(db, TENANT, 'u')],
    ['legal.getLegalDocumentFile', (db) => getLegalDocumentFile(db, TENANT, 'd')],
    ['mailbox.getMailboxWatch', (db) => getMailboxWatch(db, TENANT, 1)],
    ['marketplace.readOpenTicketPosting', (db) => readOpenTicketPosting(db, TENANT, 1)],
    ['prd.getSpec', (db) => getSpec(db, TENANT, 's')],
    ['realization.getRealization', (db) => getRealization(db, TENANT, 'r')],
    ['skills.getSkill', (db) => getSkill(db, TENANT, 'k')],
    ['tenant.getManagedAgentHostRequest', (db) => getManagedAgentHostRequest(db, TENANT, 1)],
    ['youtube.getYouTubeUpload', (db) => getYouTubeUpload(db, TENANT, 'u', 'y')],
  ];

  for (const [name, call] of cases) {
    it(`${name} filters by tenant, caps at one row, and yields null when absent`, async () => {
      const { db, seen } = fakeDb();
      expect(await call(db)).toBeNull();
      expectTenantScoped(seen);
      expect(seen.limit).toBe(1);
    });
  }
});

describe('regression: deleteInTenant ports keep the tenant predicate and their own 404', () => {
  const cases: Array<[string, (db: never) => Promise<unknown>]> = [
    ['sso.deleteConnection', (db) => deleteConnection({} as never, db, TENANT, 1)],
    ['sso.removeDomain', (db) => removeDomain(db, TENANT, 1)],
    ['finance.deleteCalculation', (db) => deleteCalculation(db, TENANT, 1)],
    ['investor.detach', (db) => detach(db, TENANT, 1)],
    ['people.deleteEmergencyContact', (db) => deleteEmergencyContact(db, TENANT, 1)],
  ];

  for (const [name, call] of cases) {
    it(`${name} scopes the delete to the tenant and still throws a 404 when nothing was deleted`, async () => {
      const { db, seen } = fakeDb();
      await expect(call(db)).rejects.toMatchObject({ status: 404 });
      expectTenantScoped(seen);
    });
  }
});

/** A fake chain whose every terminal (limit / returning / await) resolves to `rows`. */
function recordingDb(rows: unknown[] = []) {
  const seen: { where?: SQL; limit?: number; orderBy?: unknown[]; deleted?: boolean } = {};
  const result = () => Promise.resolve(rows);
  const chain: Record<string, unknown> = {
    select: () => chain,
    delete: () => { seen.deleted = true; return chain; },
    from: () => chain,
    where: (w: SQL) => { seen.where = w; return chain; },
    orderBy: (...o: unknown[]) => { seen.orderBy = o; return chain; },
    limit: (n: number) => { seen.limit = n; return result(); },
    returning: () => result(),
    then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => result().then(resolve, reject),
  };
  return { db: chain as never, seen };
}

function paramsOf(seen: { where?: SQL }): unknown[] {
  expect(seen.where).toBeDefined();
  return dialect.sqlToQuery(seen.where as SQL).params;
}

describe('regression: firstInTenant ports keep their extra predicates, not just the tenant', () => {
  it('youtube.getYouTubeUpload still filters by the userId', async () => {
    const { db, seen } = recordingDb();
    await getYouTubeUpload(db, TENANT, 'user-77', 'upload-1');
    expect(paramsOf(seen)).toEqual(expect.arrayContaining([TENANT, 'user-77', 'upload-1']));
  });

  it("marketplace.readOpenTicketPosting still filters on status 'open'", async () => {
    const { db, seen } = recordingDb();
    await readOpenTicketPosting(db, TENANT, 31);
    expect(paramsOf(seen)).toEqual(expect.arrayContaining([TENANT, 31, 'open']));
  });

  it('canvas.getCanvasWidget scopes the by-id lookup to the tenant, caps at one row, yields null', async () => {
    const { db, seen } = recordingDb();
    expect(await getCanvasWidget(db, {} as never, TENANT, 'widget-9')).toBeNull();
    expect(paramsOf(seen)).toEqual(expect.arrayContaining([TENANT, 'widget-9']));
    expect(seen.limit).toBe(1);
  });

  it('canvas.getCanvasWidget maps a found row through widgetView', async () => {
    const { db } = recordingDb([{
      id: 'widget-10', tenantId: TENANT, widgetKey: 'k', name: 'N', permissions: [],
      createdAt: new Date(0), updatedAt: new Date(0),
    }]);
    const view = await getCanvasWidget(db, {} as never, TENANT, 'widget-10');
    expect(view).toMatchObject({ id: 'widget-10', key: 'k', permissions: [] });
  });
});

describe('regression: firstInTenantAs ports yield null when absent and keep tenant + id', () => {
  const cases: Array<[string, unknown, (db: never) => Promise<unknown>]> = [
    ['legal.getLegalDocumentFile', 'doc-5', (db) => getLegalDocumentFile(db, TENANT, 'doc-5')],
    ['skills.getSkill', 'skill-5', (db) => getSkill(db, TENANT, 'skill-5')],
    ['mailbox.getMailboxWatch', 55, (db) => getMailboxWatch(db, TENANT, 55)],
  ];
  for (const [name, id, call] of cases) {
    it(`${name} is null for a missing row and filters by tenant and ${String(id)}`, async () => {
      const { db, seen } = recordingDb();
      expect(await call(db)).toBeNull();
      expect(paramsOf(seen)).toEqual(expect.arrayContaining([TENANT, id]));
      expect(seen.limit).toBe(1);
    });
  }
});

describe('regression: deleteInTenant ports for challenge and realization keep tenant + id and return void', () => {
  it('challenge.deleteChallenge deletes by tenant and id and resolves undefined even when nothing matched', async () => {
    const { db, seen } = recordingDb();
    expect(await deleteChallenge(db, TENANT, 'ch-1')).toBeUndefined();
    expect(seen.deleted).toBe(true);
    expect(paramsOf(seen)).toEqual(expect.arrayContaining([TENANT, 'ch-1']));
  });

  it('realization.deleteRealization deletes by tenant and id and resolves undefined even when nothing matched', async () => {
    const { db, seen } = recordingDb();
    expect(await deleteRealization(db, TENANT, 're-1')).toBeUndefined();
    expect(seen.deleted).toBe(true);
    expect(paramsOf(seen)).toEqual(expect.arrayContaining([TENANT, 're-1']));
  });
});

describe('regression: listInTenant ports keep tenant scope, ordering and limit', () => {
  it('challenge.listChallenges orders by createdAt and applies the default limit of 50', async () => {
    const { db, seen } = recordingDb();
    expect(await listChallenges(db, TENANT)).toEqual([]);
    expect(paramsOf(seen)).toContain(TENANT);
    expect(seen.orderBy).toHaveLength(1);
    expect(seen.limit).toBe(50);
  });

  it('challenge.listChallenges honours an explicit limit', async () => {
    const { db, seen } = recordingDb();
    await listChallenges(db, TENANT, 7);
    expect(seen.limit).toBe(7);
  });

  it('realization.listRealizations orders by createdAt and applies the default limit of 50', async () => {
    const { db, seen } = recordingDb();
    expect(await listRealizations(db, TENANT)).toEqual([]);
    expect(paramsOf(seen)).toContain(TENANT);
    expect(seen.orderBy).toHaveLength(1);
    expect(seen.limit).toBe(50);
  });

  it('people.listDimensions orders by position then key and is unbounded', async () => {
    const { db, seen } = recordingDb([{ id: 1 }]);
    expect(await listDimensions(db, TENANT)).toEqual([{ id: 1 }]);
    expect(paramsOf(seen)).toContain(TENANT);
    expect(seen.orderBy).toHaveLength(2);
    expect(seen.limit).toBeUndefined();
  });
});

describe('regression: skills.listSkills and investor module lists keep their predicates', () => {
  it('listSkills keeps tenant, the status filter, updatedAt ordering and limit 200', async () => {
    const { db, seen } = recordingDb();
    expect(await listSkills(db, TENANT, 'approved' as never)).toEqual([]);
    expect(paramsOf(seen)).toEqual(expect.arrayContaining([TENANT, 'approved']));
    expect(seen.orderBy).toHaveLength(1);
    expect(seen.limit).toBe(200);
  });

  it('listSkills without a status filters by tenant only', async () => {
    const { db, seen } = recordingDb();
    await listSkills(db, TENANT);
    expect(paramsOf(seen)).toEqual([TENANT]);
  });

  it('allModules with a tenant filters by that tenant, ordered by position then key', async () => {
    const { db, seen } = recordingDb();
    await allModules(db, TENANT);
    expect(paramsOf(seen)).toEqual([TENANT]);
    expect(seen.orderBy).toHaveLength(2);
  });

  it('allModules with a null tenant still renders the untenanted-only predicate', async () => {
    const { db, seen } = recordingDb();
    await allModules(db, null);
    const q = dialect.sqlToQuery(seen.where as SQL);
    expect(q.sql).toContain('is null');
    expect(q.params).toEqual([]);
  });

  it('visibleModules keeps the rung bound alongside the nullable tenant predicate', async () => {
    const { db, seen } = recordingDb();
    await visibleModules(db, TENANT, 3);
    expect(paramsOf(seen)).toEqual(expect.arrayContaining([TENANT, 3]));
    expect(seen.orderBy).toHaveLength(2);
  });
});

describe('regression: existsInTenant ports keep tenant + predicates and return a boolean', () => {
  it('companies.companyInTenant is false when absent and true when found, scoped to tenant and company', async () => {
    const absent = recordingDb();
    expect(await companyInTenant(absent.db, TENANT, 88)).toBe(false);
    expect(paramsOf(absent.seen)).toEqual(expect.arrayContaining([TENANT, 88]));
    expect(absent.seen.limit).toBe(1);
    expect(await companyInTenant(recordingDb([{ one: 1 }]).db, TENANT, 88)).toBe(true);
  });

  it("realization.projectHasLiveProof keeps the project and 'built' predicates", async () => {
    const { db, seen } = recordingDb();
    expect(await projectHasLiveProof(db, TENANT, 12)).toBe(false);
    expect(paramsOf(seen)).toEqual(expect.arrayContaining([TENANT, 12, 'built']));
    expect(seen.limit).toBe(1);
    expect(await projectHasLiveProof(recordingDb([{ one: 1 }]).db, TENANT, 12)).toBe(true);
  });

  it('skills.skillProposedByExecution keeps tenant and execution id', async () => {
    const { db, seen } = recordingDb();
    expect(await skillProposedByExecution(db, TENANT, 909)).toBe(false);
    expect(paramsOf(seen)).toEqual(expect.arrayContaining([TENANT, 909]));
    expect(await skillProposedByExecution(recordingDb([{ one: 1 }]).db, TENANT, 909)).toBe(true);
  });
});

describe('regression: delete-by-id and newest-first ports keep their shape and domain error', () => {
  it('finance.deleteCalculation resolves { deleted: id } when a row was deleted', async () => {
    const { db, seen } = recordingDb([{ id: 5 }]);
    expect(await deleteCalculation(db, TENANT, 5)).toEqual({ deleted: 5 });
    expect(paramsOf(seen)).toEqual(expect.arrayContaining([TENANT, 5]));
  });

  it("finance.deleteCalculation still throws ScenarioError 404 'calculation not found'", async () => {
    const { db } = recordingDb();
    await expect(deleteCalculation(db, TENANT, 5)).rejects.toMatchObject({
      name: 'ScenarioError', status: 404, message: 'calculation not found',
    });
  });

  it('people.deleteEmergencyContact resolves { deleted: id } when a row was deleted', async () => {
    const { db, seen } = recordingDb([{ id: 8 }]);
    expect(await deleteEmergencyContact(db, TENANT, 8)).toEqual({ deleted: 8 });
    expect(paramsOf(seen)).toEqual(expect.arrayContaining([TENANT, 8]));
  });

  it("people.deleteEmergencyContact still throws PeopleInsightError 404 'contact not found'", async () => {
    const { db } = recordingDb();
    await expect(deleteEmergencyContact(db, TENANT, 8)).rejects.toMatchObject({
      name: 'PeopleInsightError', status: 404, message: 'contact not found',
    });
  });

  it('challenge.listChallenges maps rows through the view, newest first', async () => {
    const { db, seen } = recordingDb([{
      id: 'c1', title: 'T', sponsor: null, status: 'draft', blueprintKey: null, projectId: null, brief: 'b',
      spec: null, plan: null, error: null, createdAt: new Date(0), updatedAt: null,
    }]);
    const out = await listChallenges(db, TENANT);
    expect(out).toEqual([expect.objectContaining({ id: 'c1', spec: {}, plan: {}, createdAt: '1970-01-01T00:00:00.000Z', updatedAt: null })]);
    expect(seen.orderBy).toHaveLength(1);
  });

  it('realization.listRealizations maps rows through the view, newest first', async () => {
    const { db, seen } = recordingDb([{
      id: 'r1', challengeId: null, projectId: null, sessionId: null, targetKey: 'k', title: 'T', strategy: 's',
      status: 'built', liveUrl: null, spec: null, plan: null, result: null, error: null, verdict: 'bogus',
      verdictMetric: null, decidedAt: null, measure: null, createdAt: new Date(0), updatedAt: null,
    }]);
    const out = await listRealizations(db, TENANT);
    expect(out).toEqual([expect.objectContaining({ id: 'r1', verdict: null, result: {}, createdAt: '1970-01-01T00:00:00.000Z' })]);
    expect(seen.orderBy).toHaveLength(1);
  });
});

describe('regression: predicate assertions the earlier ports left implicit', () => {
  it('realization.projectHasLiveProof keeps the live_url, measure and ungraded verdict predicates', async () => {
    const { db, seen } = recordingDb();
    await projectHasLiveProof(db, TENANT, 12);
    const q = dialect.sqlToQuery(seen.where as SQL);
    expect(q.sql).toContain('"live_url" is not null');
    expect(q.sql).toContain('"measure" is not null');
    expect(q.sql).toContain('"verdict" is null');
  });

  it('investor.visibleModules with a null tenant renders tenant IS NULL combined with the rung bound', async () => {
    const { db, seen } = recordingDb();
    await visibleModules(db, null, 2);
    const q = dialect.sqlToQuery(seen.where as SQL);
    expect(q.sql).toContain('"tenant_id" is null');
    expect(q.sql).toContain('"required_rung" <=');
    expect(q.params).toEqual([2]);
  });
});
