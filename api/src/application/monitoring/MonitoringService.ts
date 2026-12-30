import { deleteIncidentConfig, ownsIncidentConfig } from '../incident/incidentOwnership';
/**
 * MonitoringService — active monitoring: diagram boards, monitor pins and the rollup report.
 *
 * A monitor watches something (heartbeat / http check / external webhook signal /
 * platform metric threshold). Evaluating one, and the breach → incident bridge, is
 * MonitorEvaluationService.
 */
import { and, desc, eq, sql } from 'drizzle-orm';
import {
  monitoringBoards, monitors, monitorEvents, prodIncidents,
} from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { bumpCacheVersion, getCacheVersion, getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { monitoringVersionKey, incidentVersionKey } from '../insights/versionKeys';
import { BACKEND_HEALTH_MARKER } from '../backend/adapters/handlerEngineSource';
import type { HttpCheckConfig } from './httpCheck';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

export type MonitorType = 'heartbeat' | 'http_check' | 'webhook' | 'metric_threshold' | 'manual';

/**
 * What a monitor row's `config` may hold.
 *
 * The `http_check` half is `HttpCheckConfig` by EXTENSION rather than by repetition:
 * a stored monitor is one of those plus a schedule, and restating `url` / `method` /
 * `bodyMatch` here would be two declarations of one shape — the way a field comes to
 * mean something slightly different on each side.
 */
export interface MonitorConfig extends HttpCheckConfig {
  intervalSeconds?: number;   // heartbeat staleness window
  metric?: string;            // metric_threshold: an AlertMetric
  comparator?: string;        // gt|lt|gte|lte
  threshold?: number;
  windowDays?: number;
}

export type MonitorRow = typeof monitors.$inferSelect;

/**
 * A monitor as safely returned to a client: the signal webhook secret is stripped,
 * because a board/monitor read is MEMBER+ and the secret would let any member forge
 * signals. Whether a secret EXISTS is surfaced as a boolean; the full secret-bearing
 * signalUrl is minted only on the manager-gated GET /monitors/:id (via resolveSignalToken).
 */
export type PublicMonitor = Omit<MonitorRow, 'webhookSecret'> & { hasSignalSecret: boolean };

function toPublicMonitor(m: MonitorRow): PublicMonitor {
  const { webhookSecret, ...rest } = m;
  return { ...rest, hasSignalSecret: !!webhookSecret };
}

/** A short per-monitor secret token for the signal webhook. */
function newSecret(): string {
  return crypto.randomUUID().replace(/-/g, '');
}

/**
 * The board and the affected-system tag generated backend monitors carry.
 *
 * `affectedSystem` is the identity here, not the label: a label is editable by
 * anyone with the board open, and matching on one would make a redeploy create a
 * second monitor the moment somebody renamed the first.
 */
const DEPLOYED_BACKEND_BOARD = 'Deployed backends';
const DEPLOYED_BACKEND_SYSTEM = 'project-backend';

export class MonitoringService {
  constructor(private readonly db: Db) {}

  // ── Cached reads + invalidation ────────────────────────────────────────────
  // These lived in `monitoringRoutes.ts`, which meant the HTTP layer knew the key
  // shape and the version tokens, and the unauthenticated webhook route had to
  // remember to bump them after a signal. Both now belong to the service that
  // owns the data: every writer invalidates, and there is one place to look.

  /** Age out both cached reads for a tenant. Called by every write below. */
  invalidate(env: Env, tenantId: number): Promise<unknown> {
    return bumpCacheVersion(env, monitoringVersionKey(tenantId));
  }

  /** Incident + monitor rollup, keyed on BOTH version tokens because it folds
   *  incident state in — an incident write must refresh it too. */
  async getCachedReport(env: Env, tenantId: number) {
    const [mv, iv] = await Promise.all([
      getCacheVersion(env, monitoringVersionKey(tenantId)),
      getCacheVersion(env, incidentVersionKey(tenantId)),
    ]);
    return getOrSetCached(env, `monitoring:report:${tenantId}:v:${mv}:${iv}`, () => this.getReport(tenantId));
  }

  /** Board list with its per-board monitor rollup. */
  async getCachedBoards(env: Env, tenantId: number) {
    const ver = await getCacheVersion(env, monitoringVersionKey(tenantId));
    return getOrSetCached(env, `monitoring:boards:${tenantId}:v:${ver}`, () => this.listBoards(tenantId));
  }

  // ── Boards ─────────────────────────────────────────────────────────────────
  async createBoard(tenantId: number, input: { name: string; projectId?: number | null; imageKey?: string | null; imageWidth?: number | null; imageHeight?: number | null }) {
    const [row] = await this.db.insert(monitoringBoards).values({
      tenantId, name: input.name.slice(0, 255), projectId: input.projectId ?? null,
      imageKey: input.imageKey ?? null, imageWidth: input.imageWidth ?? null, imageHeight: input.imageHeight ?? null,
    }).returning();
    return row!;
  }

  async listBoards(tenantId: number) {
    const boards = await this.db.select().from(monitoringBoards)
      .where(eq(monitoringBoards.tenantId, tenantId)).orderBy(desc(monitoringBoards.updatedAt));
    // Attach a monitor count + worst status per board (small N; one grouped read).
    const counts = await this.db
      .select({ boardId: monitors.boardId, status: monitors.status, n: sql<number>`count(*)::int` })
      .from(monitors).where(eq(monitors.tenantId, tenantId)).groupBy(monitors.boardId, monitors.status);
    return boards.map((b) => {
      const mine = counts.filter((c) => c.boardId === b.id);
      const total = mine.reduce((a, c) => a + c.n, 0);
      const breached = mine.find((c) => c.status === 'breached')?.n ?? 0;
      return { ...b, monitorCount: total, breachedCount: breached };
    });
  }

  async getBoard(tenantId: number, boardId: string) {
    const [board] = await this.db.select().from(monitoringBoards)
      .where(and(eq(monitoringBoards.id, boardId), eq(monitoringBoards.tenantId, tenantId))).limit(1);
    if (!board) return null;
    const mons = await this.db.select().from(monitors)
      .where(scopedToTenant(monitors, tenantId, eq(monitors.boardId, boardId))).orderBy(desc(monitors.createdAt));
    return { board, monitors: mons.map(toPublicMonitor) };
  }

  async updateBoard(tenantId: number, boardId: string, patch: { name?: string; projectId?: number | null; imageKey?: string | null; imageWidth?: number | null; imageHeight?: number | null }): Promise<void> {
    const set: Record<string, unknown> = { updatedAt: new Date() };
    if (patch.name !== undefined) set.name = patch.name.slice(0, 255);
    if (patch.projectId !== undefined) set.projectId = patch.projectId;
    if (patch.imageKey !== undefined) set.imageKey = patch.imageKey;
    if (patch.imageWidth !== undefined) set.imageWidth = patch.imageWidth;
    if (patch.imageHeight !== undefined) set.imageHeight = patch.imageHeight;
    await this.db.update(monitoringBoards).set(set).where(and(eq(monitoringBoards.id, boardId), eq(monitoringBoards.tenantId, tenantId)));
  }

  async deleteBoard(tenantId: number, boardId: string): Promise<void> {
    return deleteIncidentConfig(this.db, monitoringBoards, tenantId, boardId);
  }

  // ── Monitors ─────────────────────────────────────────────────────────────
  private async ownedBoard(tenantId: number, boardId: string): Promise<boolean> {
    return ownsIncidentConfig(this.db, monitoringBoards, tenantId, boardId);
  }

  async createMonitor(tenantId: number, boardId: string, input: {
    label: string; description?: string | null; posX?: number; posY?: number;
    monitorType?: MonitorType; config?: MonitorConfig; affectedSystem?: string | null;
    severity?: string; escalationPolicyId?: string | null; projectId?: number | null;
  }) {
    if (!(await this.ownedBoard(tenantId, boardId))) throw new Error('Board not found in workspace');
    const [board] = await this.db.select({ projectId: monitoringBoards.projectId }).from(monitoringBoards).where(scopedToTenant(monitoringBoards, tenantId, eq(monitoringBoards.id, boardId))).limit(1);
    const [row] = await this.db.insert(monitors).values({
      tenantId, boardId,
      projectId: input.projectId ?? board?.projectId ?? null,
      label: input.label.slice(0, 255),
      description: input.description ?? null,
      posX: input.posX ?? 0.5, posY: input.posY ?? 0.5,
      monitorType: input.monitorType ?? 'webhook',
      config: (input.config ?? {}) as Record<string, unknown>,
      affectedSystem: input.affectedSystem ?? null,
      severity: input.severity ?? 'sev3',
      escalationPolicyId: input.escalationPolicyId ?? null,
      webhookSecret: newSecret(),
    }).returning();
    return row!;
  }

  /**
   * The board every self-hosted backend monitor lives on, created on first use.
   *
   * One board per workspace rather than one per project: a customer with six
   * projects deployed into their own cloud wants one page that answers "is any of
   * it down", and six boards holding one monitor each is a directory, not a view.
   */
  private async deployedBackendBoardId(tenantId: number): Promise<string> {
    const [existing] = await this.db
      .select({ id: monitoringBoards.id })
      .from(monitoringBoards)
      .where(and(eq(monitoringBoards.tenantId, tenantId), eq(monitoringBoards.name, DEPLOYED_BACKEND_BOARD)))
      .limit(1);
    if (existing) return existing.id;
    const board = await this.createBoard(tenantId, { name: DEPLOYED_BACKEND_BOARD });
    return board.id;
  }

  /**
   * Watch a backend that runs in the CUSTOMER's own cloud.
   *
   * ── WHY THIS EXISTS ───────────────────────────────────────────────────────
   * A self-hosted strategy reports where it landed exactly once, at deploy time,
   * and nothing ever asks again. A CloudFormation stack deleted from the console,
   * a Cloud Run service scaled to zero revisions, an Azure app stopped for
   * billing — all three leave the platform showing a stale address as the place
   * to point provider webhooks at, and the first anyone hears of it is the
   * provider's retry log. That is a worse failure than the platform-hosted case
   * precisely because the thing that broke is somewhere we cannot see.
   *
   * ── WHY A MONITOR AND NOT A NEW SWEEP ─────────────────────────────────────
   * `runMonitorSweep` already evaluates `http_check` monitors every five minutes,
   * opens an incident on breach, pages on-call and dispatches triage. A second
   * sweep would be a second set of rules about what "down" means and who gets
   * woken up. The generated health route is a plain GET returning JSON, which is
   * exactly what an http_check consumes — so this is a row, not a mechanism.
   *
   * `bodyMatch` rather than status alone: a Function URL whose Lambda has been
   * deleted can still answer 200 from an edge, and a Cloud Run revision that
   * failed to start answers 503 through a load balancer that is itself healthy.
   * The generated engine only ever emits `"ok":true` when it is the thing
   * answering.
   *
   * Idempotent per project: a redeploy updates the URL in place rather than
   * accumulating one monitor per deployment.
   */
  async watchDeployedBackend(tenantId: number, input: {
    projectId: number;
    projectName: string;
    /** Origin the deployment reported, e.g. `https://acme-backend.example.workers.dev`. */
    deployedUrl: string;
    /** Path the generated engine serves its readiness on. */
    healthPath: string;
  }): Promise<void> {
    const url = `${input.deployedUrl.replace(/\/$/, '')}${input.healthPath}`;
    const config = { url, method: 'GET', bodyMatch: BACKEND_HEALTH_MARKER };

    const [existing] = await this.db
      .select({ id: monitors.id })
      .from(monitors)
      .where(and(
        eq(monitors.tenantId, tenantId),
        eq(monitors.projectId, input.projectId),
        eq(monitors.affectedSystem, DEPLOYED_BACKEND_SYSTEM),
      ))
      .limit(1);

    if (existing) {
      // Re-activated as well as re-pointed: a project switched back to a
      // self-hosted strategy after a spell on the platform ingress must start
      // being watched again, and a monitor that stayed inactive would look
      // present and report nothing.
      await this.updateMonitor(tenantId, existing.id, { config, active: true });
      return;
    }

    await this.createMonitor(tenantId, await this.deployedBackendBoardId(tenantId), {
      label: `${input.projectName} — deployed backend`.slice(0, 255),
      description:
        'Generated by Builderforce when this project reported a self-hosted deployment. It asks the '
        + 'deployed backend\'s own readiness route whether it is answering. A breach means the address '
        + 'your providers are pointed at is not serving — check the deployment in your own cloud console.',
      monitorType: 'http_check',
      config,
      affectedSystem: DEPLOYED_BACKEND_SYSTEM,
      // A customer-facing backend that has stopped answering is not a sev3: every
      // webhook aimed at it is failing while it is down.
      severity: 'sev2',
      projectId: input.projectId,
    });
  }

  /**
   * Stop watching a project's deployed backend.
   *
   * Deactivated rather than deleted: the monitor carries its own breach history,
   * and a project that moves back to a self-hosted strategy should resume with
   * that history intact rather than as a fresh row with no past.
   */
  async unwatchDeployedBackend(tenantId: number, projectId: number): Promise<void> {
    await this.db
      .update(monitors)
      .set({ active: false, updatedAt: new Date() })
      .where(and(
        eq(monitors.tenantId, tenantId),
        eq(monitors.projectId, projectId),
        eq(monitors.affectedSystem, DEPLOYED_BACKEND_SYSTEM),
      ));
  }

  async updateMonitor(tenantId: number, monitorId: string, patch: {
    label?: string; description?: string | null; posX?: number; posY?: number;
    monitorType?: MonitorType; config?: MonitorConfig; affectedSystem?: string | null;
    severity?: string; escalationPolicyId?: string | null; projectId?: number | null; active?: boolean;
  }): Promise<void> {
    const set: Record<string, unknown> = { updatedAt: new Date() };
    for (const k of ['label', 'description', 'posX', 'posY', 'monitorType', 'affectedSystem', 'severity', 'escalationPolicyId', 'projectId', 'active'] as const) {
      if (patch[k] !== undefined) set[k] = patch[k];
    }
    if (patch.config !== undefined) set.config = patch.config as Record<string, unknown>;
    if (typeof patch.label === 'string') set.label = patch.label.slice(0, 255);
    await this.db.update(monitors).set(set).where(and(eq(monitors.id, monitorId), eq(monitors.tenantId, tenantId)));
  }

  async deleteMonitor(tenantId: number, monitorId: string): Promise<void> {
    await this.db.delete(monitors).where(and(eq(monitors.id, monitorId), eq(monitors.tenantId, tenantId)));
  }

  async getMonitor(tenantId: number, monitorId: string) {
    const [monitor] = await this.db.select().from(monitors)
      .where(and(eq(monitors.id, monitorId), eq(monitors.tenantId, tenantId))).limit(1);
    if (!monitor) return null;
    const events = await this.db.select().from(monitorEvents)
      .where(scopedToTenant(monitorEvents, tenantId, eq(monitorEvents.monitorId, monitorId))).orderBy(desc(monitorEvents.createdAt)).limit(100);
    return { monitor: toPublicMonitor(monitor), events };
  }

  /**
   * The signal webhook secret for a tenant-scoped monitor — used ONLY by the
   * manager-gated GET /monitors/:id to mint the signalUrl. Kept out of getMonitor so
   * the secret can never ride a MEMBER+ read.
   */
  async resolveSignalToken(tenantId: number, monitorId: string): Promise<string | null> {
    const [row] = await this.db.select({ webhookSecret: monitors.webhookSecret }).from(monitors)
      .where(and(eq(monitors.id, monitorId), eq(monitors.tenantId, tenantId))).limit(1);
    return row?.webhookSecret ?? null;
  }

  // ── Reporting ────────────────────────────────────────────────────────────

  /** Incident + monitor rollup for the reporting view. */
  async getReport(tenantId: number) {
    const monitorStatus = await this.db
      .select({ status: monitors.status, n: sql<number>`count(*)::int` })
      .from(monitors).where(eq(monitors.tenantId, tenantId)).groupBy(monitors.status);
    let mTotal = 0, mOk = 0, mBreached = 0, mUnknown = 0;
    for (const r of monitorStatus) {
      mTotal += r.n;
      if (r.status === 'ok') mOk = r.n;
      else if (r.status === 'breached') mBreached = r.n;
      else mUnknown += r.n;
    }
    const monitorRollup = { total: mTotal, ok: mOk, breached: mBreached, unknown: mUnknown };

    const incs = await this.db.select({
      id: prodIncidents.id, title: prodIncidents.title, severity: prodIncidents.severity, status: prodIncidents.status,
      affectedSystem: prodIncidents.affectedSystem, startedAt: prodIncidents.startedAt, resolvedAt: prodIncidents.resolvedAt, source: prodIncidents.source,
    }).from(prodIncidents).where(eq(prodIncidents.tenantId, tenantId)).orderBy(desc(prodIncidents.startedAt)).limit(500);

    const bySeverity: Record<string, number> = {};
    const bySystem: Record<string, number> = {};
    const bySource: Record<string, number> = {};
    let open = 0;
    const mttrs: number[] = [];
    for (const i of incs) {
      if (i.status !== 'resolved') open += 1;
      bySeverity[i.severity] = (bySeverity[i.severity] ?? 0) + 1;
      const sys = i.affectedSystem ?? 'Unclassified';
      bySystem[sys] = (bySystem[sys] ?? 0) + 1;
      bySource[i.source] = (bySource[i.source] ?? 0) + 1;
      if (i.resolvedAt) mttrs.push((new Date(i.resolvedAt).getTime() - new Date(i.startedAt).getTime()) / 60_000);
    }
    const mttrMinutes = mttrs.length ? Math.round(mttrs.reduce((a, b) => a + b, 0) / mttrs.length) : null;

    return {
      monitors: monitorRollup,
      incidents: {
        total: incs.length, open, bySeverity, bySystem, bySource, mttrMinutes,
        recent: incs.slice(0, 10),
      },
    };
  }
}
