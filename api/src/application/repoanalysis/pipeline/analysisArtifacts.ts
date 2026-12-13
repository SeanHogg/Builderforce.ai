/**
 * `repo_analysis_artifacts` — the rows the `analyzing` stage generates, and the token usage
 * each one is metered as. Every write upserts on `(run_id, kind)`, so a retried tick or a
 * repair (`/retry`) overwrites instead of duplicating.
 */
import { eq } from 'drizzle-orm';
import { scopedToTenant } from '../../../infrastructure/database/tenantScope';
import { usageDatabaseOf } from '../../llm/usageLedger';
import type { ArtifactKind, GeneratedArtifact } from '../../repoanalysis/types';
import { llmUsageLog, repoAnalysisArtifacts } from '../../../infrastructure/database/schema';
import { ARTIFACT_TITLES, type AnalysisHost, type Cursor } from './analysisRunnerTypes';
import { reportFailureAs } from '../../observability/reportedFailure';

export async function upsertArtifact(host: AnalysisHost, cursor: Cursor, art: GeneratedArtifact, status: string): Promise<void> {
  await host.db
    .insert(repoAnalysisArtifacts)
    .values({
      tenantId: cursor.tenantId,
      segmentId: cursor.segmentId ?? undefined,
      runId: cursor.runId,
      projectId: cursor.projectId,
      kind: art.kind,
      title: art.title,
      bodyMd: art.bodyMd,
      dataJson: art.dataJson,
      model: art.model,
      tokens: art.tokens,
      status,
    })
    .onConflictDoUpdate({
      target: [repoAnalysisArtifacts.runId, repoAnalysisArtifacts.kind],
      set: { title: art.title, bodyMd: art.bodyMd, dataJson: art.dataJson, model: art.model, tokens: art.tokens, status, updatedAt: new Date() },
    });
}

/** A placeholder row (`failed` or `skipped`) for a kind that produced no artifact. */
export function upsertPlaceholderArtifact(
  host: AnalysisHost,
  cursor: Cursor,
  kind: ArtifactKind,
  status: 'failed' | 'skipped',
  bodyMd: string,
  dataJson = '{}',
): Promise<void> {
  return upsertArtifact(host, cursor, { kind, title: ARTIFACT_TITLES[kind], bodyMd, dataJson, model: null, tokens: 0 }, status);
}

export function upsertFailedArtifact(host: AnalysisHost, cursor: Cursor, kind: ArtifactKind, message: string): Promise<void> {
  return upsertPlaceholderArtifact(host, cursor, kind, 'failed', `_This section could not be generated: ${message}_`, JSON.stringify({ error: message }));
}

/** The complete artifacts already stored for a run, keyed by kind (the later stages read these as priors). */
export async function loadPriorArtifacts(host: AnalysisHost, run: { runId: string; tenantId: number }): Promise<Partial<Record<ArtifactKind, GeneratedArtifact>>> {
  const rows = await host.db
    .select({ kind: repoAnalysisArtifacts.kind, dataJson: repoAnalysisArtifacts.dataJson, status: repoAnalysisArtifacts.status })
    .from(repoAnalysisArtifacts)
    .where(scopedToTenant(repoAnalysisArtifacts, run.tenantId, eq(repoAnalysisArtifacts.runId, run.runId)));
  const out: Partial<Record<ArtifactKind, GeneratedArtifact>> = {};
  for (const r of rows) {
    if (r.status !== 'complete') continue;
    out[r.kind as ArtifactKind] = {
      kind: r.kind as ArtifactKind,
      title: '',
      bodyMd: '',
      dataJson: r.dataJson ?? '{}',
      model: null,
      tokens: 0,
    };
  }
  return out;
}

export async function meterUsage(host: AnalysisHost, cursor: Cursor, art: GeneratedArtifact): Promise<void> {
  if (!art.tokens || !art.model) return;
  // Written to the ledger's own database (operational in production) — the core
  // copy is not read by any meter, so a row there was usage nobody was billed for.
  await usageDatabaseOf(host.db)
    .insert(llmUsageLog)
    .values({
      tenantId: cursor.tenantId,
      userId: cursor.triggeredBy ?? null,
      llmProduct: 'builderforceLLM',
      model: art.model,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: art.tokens,
      useCase: `repo_analysis_${art.kind}`,
    })
    .catch(reportFailureAs(host.reportError, 'meterUsage', '[analysis-runner] usage metering failed', {
      runId: cursor.runId,
      executionId: cursor.executionId ?? null,
      tenantId: cursor.tenantId,
      model: art.model,
    }));
}
