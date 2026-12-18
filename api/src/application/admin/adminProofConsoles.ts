/**
 * The superadmin "proof consoles": the Wizard-of-Oz operator queue and the pilot report.
 *
 * ── WHY THIS IS HERE AND NOT ON THE GENERATED SITE (UX-G008) ────────────────
 * Both reads used to be public handlers (`/queue`, `/pilot-report`, `verify: 'none'`)
 * behind a public page, and each reply carried requester / cohort contacts. They are
 * now read server-side, behind `superAdminMiddleware`, from the same site collections
 * the proof's forms write to. A site collection is still write-only from the internet.
 *
 * One reader serves both consoles; the two differ only in the collection they read
 * and in how a payload is shaped into a row, so neither grows a copy of the query.
 */

import { and, desc, eq, inArray, isNotNull } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { realizations, siteCollections, siteRecords, tenants } from '../../infrastructure/database/schema';
import { acrossTenants } from '../../infrastructure/database/tenantScope';
import { appsDatabaseOf } from '../ide/appsDatabase';
import { PILOT_COHORT, PILOT_COLLECTION } from '../realization/targets/pilot';
import { WIZARD_OF_OZ_COLLECTION, WIZARD_OF_OZ_SLA_MINUTES } from '../realization/targets/wizardOfOz';

/** Rows returned per console. The collections are small by construction (a test, not a service). */
export const PROOF_CONSOLE_ROW_CAP = 100;

const MINUTE_MS = 60_000;

interface ProofRowBase {
  id: number;
  tenantId: number;
  tenantName: string | null;
  projectId: number;
  createdAt: string;
}

export interface QueueRow extends ProofRowBase {
  ask: string;
  urgency: string | null;
  /** Who to reply to. */
  email: string | null;
  minutesWaiting: number;
  overdue: boolean;
}

export interface QueueConsole {
  slaMinutes: number;
  waiting: number;
  overdue: number;
  oldestMinutes: number;
  rows: QueueRow[];
}

export interface PilotRow extends ProofRowBase {
  who: string | null;
  used: string | null;
  disappointed: string | null;
  friction: string;
  week: number | null;
}

export interface PilotConsole {
  cohortSize: number;
  responses: number;
  /** Whole percent of answered respondents who said "very disappointed"; null when nobody answered. */
  veryDisappointedPct: number | null;
  rows: PilotRow[];
}

interface RawProofRecord {
  id: number;
  tenantId: number;
  projectId: number;
  payload: unknown;
  email: string | null;
  createdAt: Date | string;
}

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

const asText = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null);

const iso = (value: Date | string): string => (value instanceof Date ? value.toISOString() : new Date(value).toISOString());

/**
 * Newest first, across every tenant, for ONE named collection — but only the
 * collections of projects a realization of `targetKey` built (SEC-G021). A tenant's
 * own unrelated `requests` collection shares the name and none of the provenance.
 * The caller is the superadmin gate.
 */
async function readProofCollection(
  db: Db,
  collectionName: string,
  targetKey: string,
): Promise<Array<RawProofRecord & { tenantName: string | null }>> {
  // realizations live on the primary database, the site tables on the apps one — two reads.
  const built = await db
    .select({ tenantId: realizations.tenantId, projectId: realizations.projectId })
    .from(realizations)
    .where(and(eq(realizations.targetKey, targetKey), isNotNull(realizations.projectId)));
  const projectIds = [...new Set(built.map((row) => Number(row.projectId)))];
  if (!projectIds.length) return [];
  const tenantsOfProofs = [...new Set(built.map((row) => row.tenantId))];

  const rows = await appsDatabaseOf(db)
    .select({
      id: siteRecords.id,
      tenantId: siteRecords.tenantId,
      projectId: siteCollections.projectId,
      payload: siteRecords.payload,
      email: siteRecords.email,
      createdAt: siteRecords.createdAt,
    })
    .from(siteRecords)
    .innerJoin(siteCollections, eq(siteCollections.id, siteRecords.collectionId))
    .where(
      acrossTenants(
        siteRecords,
        'platform_admin',
        and(
          eq(siteCollections.name, collectionName),
          inArray(siteCollections.projectId, projectIds),
          inArray(siteRecords.tenantId, tenantsOfProofs),
        ),
      ),
    )
    .orderBy(desc(siteRecords.id))
    .limit(PROOF_CONSOLE_ROW_CAP);

  const tenantIds = [...new Set(rows.map((row) => row.tenantId))];
  const names = new Map<number, string>();
  if (tenantIds.length) {
    // tenants live on the primary database, the site tables on the apps one — two reads, joined here.
    const found = await db.select({ id: tenants.id, name: tenants.name }).from(tenants).where(inArray(tenants.id, tenantIds));
    for (const tenant of found) names.set(tenant.id, tenant.name);
  }
  return rows.map((row) => ({ ...row, id: Number(row.id), projectId: Number(row.projectId), tenantName: names.get(row.tenantId) ?? null }));
}

/** Pure: shape raw collection rows into the operator queue and its SLA clock. */
export function buildQueueConsole(
  records: Array<RawProofRecord & { tenantName: string | null }>,
  nowMs: number,
  slaMinutes: number = WIZARD_OF_OZ_SLA_MINUTES,
): QueueConsole {
  const rows: QueueRow[] = records.map((record) => {
    const payload = asRecord(record.payload);
    const created = Date.parse(iso(record.createdAt));
    const minutesWaiting = Number.isFinite(created) ? Math.max(0, Math.round((nowMs - created) / MINUTE_MS)) : 0;
    return {
      id: record.id,
      tenantId: record.tenantId,
      tenantName: record.tenantName,
      projectId: record.projectId,
      createdAt: iso(record.createdAt),
      ask: (asText(payload.ask) ?? '').slice(0, 240),
      urgency: asText(payload.urgency),
      email: record.email ?? asText(payload.email),
      minutesWaiting,
      overdue: minutesWaiting > slaMinutes,
    };
  });
  return {
    slaMinutes,
    waiting: rows.length,
    overdue: rows.filter((row) => row.overdue).length,
    oldestMinutes: rows.reduce((oldest, row) => Math.max(oldest, row.minutesWaiting), 0),
    rows,
  };
}

/** Pure: shape raw collection rows into the pilot report and its one deciding number. */
export function buildPilotConsole(
  records: Array<RawProofRecord & { tenantName: string | null }>,
  cohortSize: number = PILOT_COHORT,
): PilotConsole {
  const rows: PilotRow[] = records.map((record) => {
    const payload = asRecord(record.payload);
    const week = Number(payload.week);
    return {
      id: record.id,
      tenantId: record.tenantId,
      tenantName: record.tenantName,
      projectId: record.projectId,
      createdAt: iso(record.createdAt),
      who: asText(payload.who),
      used: asText(payload.used),
      disappointed: asText(payload.disappointed),
      friction: (asText(payload.friction) ?? '').slice(0, 200),
      week: Number.isFinite(week) && week > 0 ? week : null,
    };
  });
  const answered = rows.filter((row) => row.disappointed);
  const very = answered.filter((row) => row.disappointed === 'very').length;
  return {
    cohortSize,
    responses: rows.length,
    veryDisappointedPct: answered.length ? Math.round((very / answered.length) * 100) : null,
    rows,
  };
}

export async function loadQueueConsole(db: Db, nowMs: number = Date.now()): Promise<QueueConsole> {
  return buildQueueConsole(await readProofCollection(db, WIZARD_OF_OZ_COLLECTION, 'wizard-of-oz'), nowMs);
}

export async function loadPilotConsole(db: Db): Promise<PilotConsole> {
  return buildPilotConsole(await readProofCollection(db, PILOT_COLLECTION, 'pilot'));
}
