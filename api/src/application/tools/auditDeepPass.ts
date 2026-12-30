/**
 * The DEEP PASS — the half of a system audit that reads the code, and the hook
 * that puts what it found back into the report.
 *
 * ── THE DEFECT THIS CLOSES ──────────────────────────────────────────────────
 * `AuditRunner.runAudit` always produced the authoritative report from the
 * deterministic `scan()` and filed a best-effort remediation ticket for an agent
 * to do the real work. The Architecture diagnostic re-scores itself on
 * completion — `AnalysisRunnerDO.recordArchitectureDiagnostic` reads the
 * `principles` artifact and calls `recordExternalRun` with the derived result —
 * and the SOC 2 / Quality / PM Vision / Privacy audits had NO equivalent. The
 * agent ran, wrote a PR, and the diagnostic still showed the path-signal
 * first-pass forever. Whatever the deep pass actually found never reached the
 * report, the project rating or the tenant rollup.
 *
 * ── THE SHAPE OF THE FIX ────────────────────────────────────────────────────
 * Two halves, exactly as the Architecture path has them:
 *
 *   • a STRUCTURED artifact the workflow emits — here, findings submitted
 *     through `audits.report_findings`, rather than a free-text summary a
 *     completion hook would have to parse;
 *   • a completion hook — {@link applyAuditFindings} — that merges them into the
 *     deterministic result and records the enriched run.
 *
 * ── WHY THE DEEP PASS CAN ONLY LOWER A SCORE ────────────────────────────────
 * The first-pass score is evidence of what EXISTS: a CI workflow, a test suite, a
 * privacy route. An agent reading the code can prove those things are broken; it
 * cannot prove there is nothing else wrong. So findings subtract and nothing
 * adds. The alternative — letting a clean deep pass raise the score — means an
 * agent that failed to look hard enough reports the project as healthier than
 * the file tree does, which is the one direction an audit must never move by
 * accident.
 *
 * A clean pass is still recorded, and it is not a no-op: the summary says the
 * deep pass ran and found nothing, which is a materially different report from
 * "nobody has looked yet" even though the number is identical.
 */

import { and, desc, eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { toolRuns } from '../../infrastructure/database/schema';
import { getSystemAudit, mergeAuditFindings, type AuditFinding, type ToolResult } from '@builderforce/agent-tools/diagnostics';
import type { ToolService, SavedToolRun } from './ToolService';

/**
 * The completion hook.
 *
 * Reads the audit's own most recent run for this project — the deterministic
 * first pass `runAudit` just wrote — merges the findings into it, and records the
 * enriched result. That in turn refreshes the project rating and the tenant
 * rollup, because `recordExternalRun` is the same door every diagnostic goes
 * through.
 *
 * Returns null when the audit id is unknown or no first pass exists: a deep pass
 * with nothing to enrich is a workflow that ran against the wrong project, and
 * fabricating a base result would publish a score derived from no evidence at all.
 */
export async function applyAuditFindings(
  db: Db,
  toolService: ToolService,
  env: Env,
  args: {
    tenantId: number;
    projectId: number;
    auditId: string;
    findings: readonly AuditFinding[];
    createdBy?: string | null;
    baseline?: ToolResult;
    audit?: ToolResult['audit'];
    codeAnalysis?: ToolResult['codeAnalysis'];
  },
): Promise<SavedToolRun | null> {
  const audit = getSystemAudit(args.auditId);
  if (!audit) return null;

  const [previous] = args.baseline ? [{ result: args.baseline }] : await db
    .select({ result: toolRuns.result })
    .from(toolRuns)
    .where(and(
      eq(toolRuns.tenantId, args.tenantId),
      eq(toolRuns.projectId, args.projectId),
      eq(toolRuns.toolId, audit.id),
    ))
    .orderBy(desc(toolRuns.createdAt))
    .limit(1);

  const base = previous?.result as ToolResult | undefined;
  if (!base || typeof base.headline !== 'string') return null;

  return toolService.recordExternalRun(env, {
    tenantId: args.tenantId,
    projectId: args.projectId,
    toolId: audit.id,
    result: { ...mergeAuditFindings(
      { ...base, metrics: base.metrics ?? [], recommendations: base.recommendations ?? [] },
      args.findings,
      { auditName: audit.name },
    ), ...(args.audit ? { audit: args.audit } : {}), ...(args.codeAnalysis ? { codeAnalysis: args.codeAnalysis } : {}) },
    createdBy: args.createdBy ?? null,
  });
}
