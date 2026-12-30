/**
 * The `writing_back` and `done` stages of a repo analysis: what a finished run leaves
 * behind (project details, Brain memory, the architecture PRD), and how it closes its
 * board task, execution row and tracked diagnostic.
 */
import { and, eq } from 'drizzle-orm';
import { ExecutionStatus } from '../../../domain/shared/types';
import { landExecution } from '../../runtime/executionLanding';
import { buildExecutionRepository } from '../../../buildExecutionRepository';
import { ToolService } from '../../tools/ToolService';
import { ARCHITECTURE_DIAGNOSTIC_ID, deriveArchitectureResult } from '@builderforce/agent-tools/diagnostics';
import { linkSpecToTask } from '../../prd/taskPrd';
import { ARTIFACT_KINDS, type ArtifactKind } from '../../repoanalysis/types';
import { projectMemories, projects, repoAnalysisArtifacts, repoAnalysisRuns, specs, tasks } from '../../../infrastructure/database/schema';
import { scopedToTenant } from '../../../infrastructure/database/tenantScope';
import { ARTIFACT_TITLES, safeJson, type AnalysisHost, type Cursor } from './analysisRunnerTypes';
import { loadPriorArtifacts, upsertPlaceholderArtifact } from './analysisArtifacts';
import { reportFailureAs } from '../../observability/reportedFailure';

const VALID_MODALITY = new Set(['designer', 'architect', 'developer']);

/** Write the run's results back into the project: details, Brain memory, skipped placeholders and the PRD. */
export async function writeBackRun(host: AnalysisHost, cursor: Cursor): Promise<void> {
  const priors = await loadPriorArtifacts(host, cursor);
  const diagnostic = priors.diagnostic ? safeJson<Record<string, unknown>>(priors.diagnostic.dataJson) : null;
  const recommendation = priors.recommendation ? safeJson<Record<string, unknown>>(priors.recommendation.dataJson) : null;

  // 1) Write the diagnostic summary back to the project details.
  if (diagnostic) {
    const set: Record<string, unknown> = { updatedAt: new Date() };
    if (typeof diagnostic.suggestedProjectDescription === 'string' && diagnostic.suggestedProjectDescription.trim()) {
      set.description = diagnostic.suggestedProjectDescription.slice(0, 2000);
    }
    if (typeof diagnostic.suggestedModality === 'string' && VALID_MODALITY.has(diagnostic.suggestedModality)) {
      set.modality = diagnostic.suggestedModality;
    }
    if (Object.keys(set).length > 1) {
      await host.db
        .update(projects)
        .set(set)
        .where(and(eq(projects.id, cursor.projectId), eq(projects.tenantId, cursor.tenantId)));
    }
  }

  // 2) Seed the Brain: consolidated project memory so future chats/agents have context.
  const summaryParts: string[] = [];
  if (diagnostic?.summary) summaryParts.push(`What it does: ${String(diagnostic.summary)}`);
  if (recommendation?.recommendation) {
    summaryParts.push(`Modernization recommendation: ${String(recommendation.recommendation)} — ${String(recommendation.rationale ?? '')}`);
  }
  if (summaryParts.length > 0) {
    const consolidated = summaryParts.join('\n\n').slice(0, 8000);
    await host.db
      .insert(projectMemories)
      .values({
        tenantId: cursor.tenantId,
        segmentId: cursor.segmentId ?? undefined,
        projectId: cursor.projectId,
        consolidatedSummary: consolidated,
      })
      .onConflictDoUpdate({
        target: projectMemories.projectId,
        set: { consolidatedSummary: consolidated, updatedAt: new Date() },
      });
  }

  // 3) Record skipped placeholders for kinds excluded by the plan (Free upsell).
  const generated = new Set(Object.keys(priors));
  const failedRows = await host.db
    .select({ kind: repoAnalysisArtifacts.kind })
    .from(repoAnalysisArtifacts)
    .where(scopedToTenant(repoAnalysisArtifacts, cursor.tenantId, eq(repoAnalysisArtifacts.runId, cursor.runId)));
  for (const r of failedRows) generated.add(r.kind);
  for (const kind of ARTIFACT_KINDS) {
    if (generated.has(kind)) continue;
    await upsertPlaceholderArtifact(host, cursor, kind, 'skipped', '_This analysis is available on the Pro plan. Upgrade to unlock the full architecture report._');
  }

  // 4) Consolidate the generated artifacts into a single PRD and write it back
  //    as the project's architecture spec — this is how the analysis result is
  //    shared ("all knowledge is shared through PRDs"). One arch PRD per project.
  await writeArchitecturePrd(host, cursor);
}

/** Build one markdown PRD from the complete artifacts and upsert it as the
 *  project's architecture spec, linking it to the Architect task. */
async function writeArchitecturePrd(host: AnalysisHost, cursor: Cursor): Promise<void> {
  const rows = await host.db
    .select({ kind: repoAnalysisArtifacts.kind, title: repoAnalysisArtifacts.title, bodyMd: repoAnalysisArtifacts.bodyMd })
    .from(repoAnalysisArtifacts)
    .where(scopedToTenant(repoAnalysisArtifacts, cursor.tenantId, eq(repoAnalysisArtifacts.runId, cursor.runId), eq(repoAnalysisArtifacts.status, 'complete')));
  if (rows.length === 0) return; // nothing usable to publish

  rows.sort((a, b) => ARTIFACT_KINDS.indexOf(a.kind as ArtifactKind) - ARTIFACT_KINDS.indexOf(b.kind as ArtifactKind));
  const sections = rows
    .map((r) => `## ${r.title || ARTIFACT_TITLES[r.kind as ArtifactKind] || r.kind}\n\n${(r.bodyMd ?? '').trim()}`)
    .join('\n\n');
  const prd = `# Architecture Analysis — ${cursor.projectName}\n\n_Generated by the Architect agent from a repository analysis._\n\n${sections}`;
  const goal = `Architecture Analysis — ${cursor.projectName}`;
  const now = new Date();

  // One arch PRD per project: update the existing one if present, else insert.
  const [existing] = await host.db
    .select({ id: specs.id })
    .from(specs)
    .where(and(eq(specs.tenantId, cursor.tenantId), eq(specs.projectId, cursor.projectId), eq(specs.kind, 'architecture')))
    .limit(1);

  let specId: string;
  if (existing) {
    specId = existing.id;
    await host.db.update(specs).set({ goal, prd, status: 'ready', updatedAt: now }).where(scopedToTenant(specs, cursor.tenantId, eq(specs.id, specId)));
  } else {
    specId = crypto.randomUUID();
    await host.db.insert(specs).values({
      id: specId,
      tenantId: cursor.tenantId,
      segmentId: cursor.segmentId ?? undefined,
      projectId: cursor.projectId,
      goal,
      kind: 'architecture',
      status: 'ready',
      prd,
      createdAt: now,
      updatedAt: now,
    });
  }

  if (cursor.taskId != null) {
    await linkSpecToTask(host.db, { taskId: cursor.taskId, specId, tenantId: cursor.tenantId, isPrimary: true });
  }
}

/** Settle the run's terminal status, close its board task and execution, and record the tracked diagnostic. */
export async function finishRun(host: AnalysisHost, cursor: Cursor): Promise<void> {
  const rows = await host.db
    .select({ kind: repoAnalysisArtifacts.kind, status: repoAnalysisArtifacts.status })
    .from(repoAnalysisArtifacts)
    .where(scopedToTenant(repoAnalysisArtifacts, cursor.tenantId, eq(repoAnalysisArtifacts.runId, cursor.runId)));
  const diagnosticOk = rows.some((r) => r.kind === 'diagnostic' && r.status === 'complete');
  const anyFailed = rows.some((r) => r.status === 'failed') || cursor.anyArtifactFailed;
  const status = !diagnosticOk ? 'failed' : anyFailed ? 'partial' : 'completed';
  await host.db
    .update(repoAnalysisRuns)
    .set({ status, stage: 'done', progress: 100, finishedAt: new Date(), updatedAt: new Date() })
    .where(scopedToTenant(repoAnalysisRuns, cursor.tenantId, eq(repoAnalysisRuns.id, cursor.runId)));

  // Close out the board Task + its execution row so the lane/agent-chip reflect
  // the terminal state. A genuine failure (no diagnostic) drops the task back to
  // To Do so it can be retried; otherwise it lands in Done.
  const ok = status !== 'failed';
  await closeTaskAndExecution(host, cursor, ok ? 'completed' : 'failed', ok ? 'done' : 'todo');

  // Record the run as a tracked project diagnostic so it contributes to the
  // project's rating (which rolls up to the tenant). Best-effort — a scoring
  // failure must not fail the analysis run.
  if (ok) {
    await recordArchitectureDiagnostic(host, cursor).catch(reportFailureAs(host.reportError, 'tickDone', '[analysis-runner] diagnostic persistence failed', {
      runId: cursor.runId,
      executionId: cursor.executionId ?? null,
      tenantId: cursor.tenantId,
    }));
  }
}

/**
 * Derive a 1–5 diagnostic score from the design-principles artifact (DRY,
 * SOLID, DDD, Patterns each 0–10 → averaged → halved) and record it as a
 * project-scoped tool_run under the architecture-analysis diagnostic id. This
 * is what makes the Architect a tracked project diagnostic.
 */
async function recordArchitectureDiagnostic(host: AnalysisHost, cursor: Cursor): Promise<void> {
  const [row] = await host.db
    .select({ dataJson: repoAnalysisArtifacts.dataJson })
    .from(repoAnalysisArtifacts)
    .where(scopedToTenant(
      repoAnalysisArtifacts,
      cursor.tenantId,
      eq(repoAnalysisArtifacts.runId, cursor.runId),
      eq(repoAnalysisArtifacts.kind, 'principles'),
      eq(repoAnalysisArtifacts.status, 'complete'),
    ))
    .limit(1);
  if (!row) return;
  const data = safeJson<Record<string, { score?: number; notes?: string }>>(row.dataJson ?? '{}');
  if (!data) return;

  // Shared 1–5 derivation (the same scorer the deterministic architecture audit
  // uses) — one source of truth for the principle→score math.
  const result = deriveArchitectureResult([
    { key: 'dry', label: 'DRY', score: data.dry?.score, notes: data.dry?.notes },
    { key: 'solid', label: 'SOLID', score: data.solid?.score, notes: data.solid?.notes },
    { key: 'ddd', label: 'DDD', score: data.ddd?.score, notes: data.ddd?.notes },
    { key: 'patterns', label: 'Patterns', score: data.patterns?.score, notes: data.patterns?.notes },
  ]);
  if (!result) return;

  await new ToolService(host.db).recordExternalRun(host.env, {
    tenantId: cursor.tenantId,
    projectId: cursor.projectId,
    toolId: ARCHITECTURE_DIAGNOSTIC_ID,
    result,
    createdBy: cursor.triggeredBy ?? null,
  });
}

/** Mark the linked execution row terminal and move the task to its final lane. */
export async function closeTaskAndExecution(host: AnalysisHost, cursor: Cursor, execStatus: 'completed' | 'failed', taskStatus: string): Promise<void> {
  const now = new Date();
  let won = true; // no linked execution row: nothing to race
  if (cursor.executionId != null) {
    // The ONE terminal transition (never overwrites a landed run); ONLY a lost race (`won === false`: another writer landed it) skips the lane move below - a landing that ERRORED is reported and the lane still moves.
    const reportLanding = reportFailureAs(host.reportError, 'closeTaskAndExecution', '[analysis-runner] terminal execution transition failed', {
      runId: cursor.runId, executionId: cursor.executionId, tenantId: cursor.tenantId, status: execStatus,
    });
    won = await landExecution(buildExecutionRepository(host.db), cursor.executionId, execStatus === 'completed' ? ExecutionStatus.COMPLETED : ExecutionStatus.FAILED)
      .then((landed) => landed.won)
      .catch((error) => { reportLanding(error); return true; });
  }
  if (won && cursor.taskId != null) {
    await host.db
      .update(tasks)
      .set({ status: taskStatus, updatedAt: now })
      .where(eq(tasks.id, cursor.taskId))
      .catch(reportFailureAs(host.reportError, 'closeTaskAndExecution', '[analysis-runner] terminal task transition failed', {
        runId: cursor.runId,
        taskId: cursor.taskId,
        tenantId: cursor.tenantId,
        status: taskStatus,
      }));
  }
}
