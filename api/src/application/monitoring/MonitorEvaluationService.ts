/**
 * MonitorEvaluationService — is a monitor breached, and what happens when it is: the
 * breach → incident bridge.
 *
 * When a monitor breaches it opens an incident (source 'monitor', carrying the monitor's
 * affected-system + severity) and fires the on-call investigation loop that already exists —
 * IncidentService.openIncident → EscalationService.pageInitial → dispatchIncidentTriage. One open
 * incident per monitor at a time (idempotent); recovery notes the incident but leaves closure +
 * RCA to the on-call responder.
 *
 * Separate from MonitoringService (boards, monitors, reporting) because a breach dispatches an agent
 * run: code that only registers a monitor, such as a backend deploy, must not depend on the dispatcher.
 *
 * Threshold evaluation reuses the alerts primitives (comparatorMatches / evaluateMetric)
 * so there is one metric-evaluation implementation, not two.
 */
import { and, eq } from 'drizzle-orm';
import { monitors, monitorEvents, prodIncidents, incidentEvents } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { IncidentService } from '../incident/IncidentService';
import { EscalationService } from '../incident/EscalationService';
import { findTenantIncidentManagerRef, dispatchIncidentTriage } from '../incident/incidentDispatch';
import { comparatorMatches } from '../alerts/runAlertSweep';
import { evaluateMetric, type EvaluateMetricArgs } from '../alerts/metricEvaluators';
import { fireEventTriggers } from '../workflow/eventTriggers';
import { httpCheck } from './httpCheck';
import { monitorCheckNeedsWrite } from './monitorCheckStamp';
import { MonitoringService, type MonitorConfig, type MonitorRow } from './MonitoringService';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

type MonitorStatus = 'ok' | 'breached' | 'unknown';
/** A single evaluation outcome; 'skip' = not sweep-evaluated (webhook/manual). */
type EvalResult = 'ok' | 'breach' | 'unknown' | 'skip';

export class MonitorEvaluationService {
  constructor(private readonly db: Db) {}

  private async addEvent(tenantId: number, monitorId: string, e: { kind: string; status?: string | null; message?: string | null; incidentId?: string | null }): Promise<void> {
    await this.db.insert(monitorEvents).values({
      tenantId, monitorId, kind: e.kind, status: e.status ?? undefined, message: e.message ?? undefined, incidentId: e.incidentId ?? undefined,
    });
  }

  // ── Evaluation + breach/recovery ────────────────────────────────────────────

  /** Evaluate ONE monitor's current condition. 'skip' for signal-driven types. */
  async evaluateMonitor(monitor: MonitorRow, env: Env, now = new Date()): Promise<EvalResult> {
    const cfg = (monitor.config ?? {}) as MonitorConfig;
    switch (monitor.monitorType) {
      case 'heartbeat': {
        if (!monitor.lastSignalAt) return 'unknown';
        const intervalMs = Math.max(30, cfg.intervalSeconds ?? 300) * 1000;
        return now.getTime() - new Date(monitor.lastSignalAt).getTime() > intervalMs ? 'breach' : 'ok';
      }
      // The rule itself lives in `httpCheck.ts`, so the Stage deployment harness can
      // ask a URL one question WITHOUT a persisted monitor row — it has no row, and
      // writing a sev2 one per stage press would page on-call for a seller's
      // half-finished app. One definition of "is this URL healthy"; this case is the
      // scheduling half of it.
      case 'http_check': return httpCheck(cfg);
      case 'metric_threshold': {
        if (!cfg.metric || !cfg.comparator || cfg.threshold == null) return 'unknown';
        const { value } = await evaluateMetric(this.db, env, {
          tenantId: monitor.tenantId, metric: cfg.metric as EvaluateMetricArgs['metric'], scopeKind: monitor.projectId != null ? 'project' : 'tenant',
          projectId: monitor.projectId, windowDays: cfg.windowDays ?? 7,
        });
        if (value == null) return 'unknown';
        return comparatorMatches(value, cfg.comparator, cfg.threshold) ? 'breach' : 'ok';
      }
      default: return 'skip'; // webhook | manual — driven by recordSignal
    }
  }

  /** Apply an evaluation result: transition status and open/close the incident. */
  async applyResult(tenantId: number, monitor: MonitorRow, result: EvalResult, env: Env, message?: string): Promise<void> {
    if (result === 'skip') return;
    const now = new Date();
    const consecutiveFailures = result === 'breach' ? monitor.consecutiveFailures + 1 : 0;
    // Stamp only when something changed or the stamp is going stale — a healthy monitor
    // no longer costs a row write per tick. See monitorCheckStamp.ts.
    const stamp = monitorCheckNeedsWrite(monitor, consecutiveFailures, now.getTime());
    if (stamp) {
      await this.db.update(monitors).set({ lastCheckedAt: now, consecutiveFailures })
        .where(scopedToTenant(monitors, tenantId, eq(monitors.id, monitor.id)));
    }

    if (result === 'breach' && monitor.status !== 'breached') {
      await this.breach(tenantId, monitor, env, message ?? `Monitor "${monitor.label}" breached`);
    } else if (result === 'ok' && monitor.status === 'breached') {
      await this.recover(tenantId, monitor, message ?? `Monitor "${monitor.label}" recovered`);
    } else if (result === 'unknown' && monitor.status === 'unknown' && stamp) {
      // "Still unknown" is recorded at the stamp's cadence, not appended every tick.
      await this.addEvent(tenantId, monitor.id, { kind: 'check', status: 'unknown', message: message ?? null });
    }
  }

  /** Open the incident for a breached monitor (idempotent) + page + dispatch triage. */
  private async breach(tenantId: number, monitor: MonitorRow, env: Env, message: string): Promise<void> {
    // Idempotency: if a still-open incident is already linked, just note it.
    if (monitor.currentIncidentId) {
      const [open] = await this.db.select({ status: prodIncidents.status }).from(prodIncidents)
        .where(and(eq(prodIncidents.id, monitor.currentIncidentId), eq(prodIncidents.tenantId, tenantId))).limit(1);
      if (open && open.status !== 'resolved') {
        await this.addEvent(tenantId, monitor.id, { kind: 'breach', status: 'breached', message, incidentId: monitor.currentIncidentId });
        return;
      }
    }

    const incidents = new IncidentService(this.db, env);
    const incidentRef = await findTenantIncidentManagerRef(this.db, tenantId);
    const opened = await incidents.openIncident(tenantId, {
      title: `Monitor: ${monitor.label}`,
      description: `${message}\n\nOpened by monitor "${monitor.label}" (${monitor.monitorType}).`,
      severity: monitor.severity as 'sev1' | 'sev2' | 'sev3' | 'sev4',
      source: 'monitor',
      affectedSystem: monitor.affectedSystem ?? null,
      projectId: monitor.projectId ?? null,
      escalationPolicyId: monitor.escalationPolicyId ?? null,
      assignedAgentRef: incidentRef,
      actorRef: 'monitor',
    });

    await this.db.update(monitors).set({
      status: 'breached', currentIncidentId: opened.incidentId, lastStatusChangeAt: new Date(), updatedAt: new Date(),
    }).where(scopedToTenant(monitors, tenantId, eq(monitors.id, monitor.id)));
    await this.addEvent(tenantId, monitor.id, { kind: 'breach', status: 'breached', message, incidentId: opened.incidentId });

    // Fire any custom workflows listening for a monitor breach (best-effort — the
    // opened incident already fired incident-created; this is the monitor-scoped event
    // so a workflow can react to the alert itself, e.g. auto-remediate the system).
    try {
      await fireEventTriggers(this.db, {
        tenantId,
        env,
        eventType: 'monitor-breach',
        payload: {
          monitorId: monitor.id, label: monitor.label, monitorType: monitor.monitorType,
          severity: monitor.severity, affectedSystem: monitor.affectedSystem ?? null,
          incidentId: opened.incidentId, message,
        },
        sourceMonitorId: monitor.id,
        sourceIncidentId: opened.incidentId,
        match: { severity: monitor.severity, affectedSystem: monitor.affectedSystem ?? null, monitorType: monitor.monitorType },
      });
    } catch (error) { /* event-trigger dispatch is best-effort */ 
      reportCaughtError(error, { source: "application/monitoring/MonitorEvaluationService.ts", operation: "breach" });
    }

    // Page on-call + dispatch the Incident Manager to triage (best-effort).
    if (opened.created) {
      await new EscalationService(this.db).pageInitial(env, tenantId, opened.incidentId).catch((error) => {
        reportCaughtError(error, { source: "application/monitoring/MonitorEvaluationService.ts", operation: "breach" });
      });
      const detail = await incidents.getIncident(tenantId, opened.incidentId);
      await dispatchIncidentTriage(env, this.db, {
        tenantId, incidentId: opened.incidentId, boardTaskId: detail?.incident.boardTaskId ?? null, incidentRef,
      }).catch((error) => {
        reportCaughtError(error, { source: "application/monitoring/MonitorEvaluationService.ts", operation: "breach" });
      });
    }
  }

  /** Monitor recovered: flip to ok, note the (still-open) incident, unlink it. */
  private async recover(tenantId: number, monitor: MonitorRow, message: string): Promise<void> {
    if (monitor.currentIncidentId) {
      const [open] = await this.db.select({ status: prodIncidents.status }).from(prodIncidents)
        .where(and(eq(prodIncidents.id, monitor.currentIncidentId), eq(prodIncidents.tenantId, tenantId))).limit(1);
      if (open && open.status !== 'resolved') {
        await this.db.insert(incidentEvents).values({
          tenantId, incidentId: monitor.currentIncidentId, kind: 'note', actorRef: 'monitor',
          message: `${message} — monitor "${monitor.label}" is healthy again (incident left open for review/RCA).`,
        });
      }
    }
    await this.db.update(monitors).set({
      status: 'ok', currentIncidentId: null, lastStatusChangeAt: new Date(), consecutiveFailures: 0, updatedAt: new Date(),
    }).where(scopedToTenant(monitors, tenantId, eq(monitors.id, monitor.id)));
    await this.addEvent(tenantId, monitor.id, { kind: 'recovery', status: 'ok', message });
  }

  /**
   * External signal (webhook / heartbeat ping / manual test). status 'ok' refreshes the
   * heartbeat + recovers; 'breach' breaches. When a numeric `value` is given and the
   * monitor has a comparator/threshold, the value is evaluated. Tenant-scoped.
   */
  async recordSignal(tenantId: number, monitorId: string, signal: { status?: 'ok' | 'breach'; value?: number; message?: string | null }, env: Env): Promise<{ status: MonitorStatus }> {
    const [monitor] = await this.db.select().from(monitors)
      .where(and(eq(monitors.id, monitorId), eq(monitors.tenantId, tenantId))).limit(1);
    if (!monitor) throw new Error('Monitor not found in workspace');

    const now = new Date();
    await this.db.update(monitors).set({ lastSignalAt: now, updatedAt: now }).where(scopedToTenant(monitors, tenantId, eq(monitors.id, monitorId)));
    await this.addEvent(tenantId, monitorId, { kind: 'signal', status: signal.status ?? null, message: signal.message ?? null });

    let result: EvalResult;
    const cfg = (monitor.config ?? {}) as MonitorConfig;
    if (signal.status) {
      result = signal.status === 'breach' ? 'breach' : 'ok';
    } else if (signal.value != null && cfg.comparator && cfg.threshold != null) {
      result = comparatorMatches(signal.value, cfg.comparator, cfg.threshold) ? 'breach' : 'ok';
    } else {
      result = 'ok'; // a bare heartbeat ping = healthy
    }
    await this.applyResult(tenantId, { ...monitor, lastSignalAt: now }, result, env, signal.message ?? undefined);
    const [after] = await this.db.select({ status: monitors.status }).from(monitors).where(scopedToTenant(monitors, tenantId, eq(monitors.id, monitorId))).limit(1);
    // Invalidate here rather than at the caller: a signal changes the rollup, and
    // the webhook route is unauthenticated and easy to forget.
    await new MonitoringService(this.db).invalidate(env, tenantId).catch(() => undefined);
    return { status: (after?.status ?? 'unknown') as MonitorStatus };
  }

  /** Resolve a monitor's webhook secret by id (for the unauthenticated signal route). */
  async monitorForSignal(monitorId: string): Promise<{ id: string; tenantId: number; webhookSecret: string | null } | null> {
    const [row] = await this.db.select({ id: monitors.id, tenantId: monitors.tenantId, webhookSecret: monitors.webhookSecret })
      .from(monitors).where(eq(monitors.id, monitorId)).limit(1);
    return row ?? null;
  }
}
