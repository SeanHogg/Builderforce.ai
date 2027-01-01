/**
 * Drizzle implementation of the `ModelEvalRepository` port: every query against `model_evals`
 * (migrations 1422, 1426, 1438). Every read is tenant-scoped.
 *
 * The promotable filter (`latestFor`, `latestForMany`) is `evalIsPromotable`
 * (promotionGate.ts) in SQL: a server eval, or a client eval of a format no server engine can
 * evaluate (`CLIENT_EVAL_FORMATS`). A pre-1426 row with no `source` counts by its engine.
 */
import { and, desc, eq, notExists, getTableColumns, inArray, or, sql, type SQL } from 'drizzle-orm';
import { CLIENT_EVAL_FORMATS, SERVER_EVAL_ENGINES, type EngineId, type EvalSource, type EvaluationRecord } from '@builderforce/model-artifact';
import type { Db } from '../database/connection';
import { modelArtifacts, modelEvals } from '../database/schema';
import {
  evalPairKey,
  type EvalPair,
  type EvalVerdictRecord,
  type ModelEvalRecord,
  type ModelEvalRepository,
  type NewModelEvalRecord,
  type StoredEvalMetrics,
} from '../../application/modelArtifacts/modelEvalRepository';

type Row = typeof modelEvals.$inferSelect;

function recordOf(row: Row): ModelEvalRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    artifactId: row.artifactId,
    datasetId: row.datasetId,
    suite: 'held-out',
    engine: row.engine as EngineId,
    source: (row.source as EvalSource | null) ?? null,
    scored: row.scored,
    rows: row.rows,
    metrics: (row.metrics ?? {}) as StoredEvalMetrics,
    artifactDigest: row.artifactDigest,
    transcriptDigest: row.transcriptDigest,
    traceId: row.traceId,
    // Validated by `evaluationRecordProblems` before insert, so a stored one parses as-is.
    record: (row.record ?? null) as EvaluationRecord | null,
    createdAt: row.createdAt,
  };
}

/** The eval's source, a pre-1426 row's inferred from its engine. */
const effectiveSource = sql`coalesce(${modelEvals.source}, CASE WHEN ${inArray(modelEvals.engine, [...SERVER_EVAL_ENGINES])} THEN 'server' ELSE 'client' END)`;

/** The promotable filter; the query joins `model_artifacts` for the format. */
const promotable: SQL = or(sql`${effectiveSource} = 'server'`, inArray(modelArtifacts.format, [...CLIENT_EVAL_FORMATS]))!;

/** Immutable artifact veto. A later plain eval or a different dataset cannot erase it. */
function vetoRows(db: Db, tenantId: number, artifactId: string | SQL) {
  return db.select({ id: modelEvals.id }).from(modelEvals).where(and(
    eq(modelEvals.tenantId, tenantId), eq(modelEvals.artifactId, artifactId),
    sql`${modelEvals.metrics} ->> 'optimizationVerdict' <> 'review'`,
  )).limit(1);
}

/**
 * The verdict page's columns (`latestForMany`): the per-row samples and the full record are
 * dropped in SQL, so they never cross the wire — a page reads summaries; `latestFor` reads all of it.
 */
const { record: _recordColumn, ...SUMMARY_COLUMNS } = getTableColumns(modelEvals);
const VERDICT_COLUMNS = { ...SUMMARY_COLUMNS, metrics: sql<unknown>`${modelEvals.metrics} - 'rowScores'`.as('metrics') };

/** A verdict row: the summary without the full record (which the query never selected). */
function verdictOf(row: Row): EvalVerdictRecord {
  const { record: _record, ...summary } = recordOf(row);
  return summary;
}

export class ModelEvalDbRepository implements ModelEvalRepository {
  constructor(private readonly db: Db) {}

  async insert(record: NewModelEvalRecord): Promise<ModelEvalRecord> {
    const [row] = await this.db.insert(modelEvals).values(record).returning();
    if (!row) throw new Error('model_evals insert returned no row');
    return recordOf(row);
  }

  async hasOptimizationVeto(tenantId: number, artifactId: string): Promise<boolean> {
    return (await vetoRows(this.db, tenantId, artifactId)).length > 0;
  }

  async latestFor(tenantId: number, artifactId: string, datasetId: string): Promise<ModelEvalRecord | null> {
    const [row] = await this.newestPromotable(getTableColumns(modelEvals), tenantId, [{ artifactId, datasetId }]);
    return row ? recordOf(row) : null;
  }

  async latestForMany(tenantId: number, pairs: readonly EvalPair[]): Promise<Map<string, EvalVerdictRecord>> {
    const out = new Map<string, EvalVerdictRecord>();
    if (pairs.length === 0) return out;
    // ONE query, each pair asked once (two models may serve one artifact).
    const wanted = [...new Map(pairs.map((pair) => [evalPairKey(pair), pair])).values()];
    for (const row of await this.newestPromotable(VERDICT_COLUMNS, tenantId, wanted)) {
      if (row.datasetId) out.set(evalPairKey({ artifactId: row.artifactId, datasetId: row.datasetId }), verdictOf(row));
    }
    return out;
  }

  /**
   * THE verdict query: the newest promotable row of each pair. Per pair it walks `idx_model_evals_latest`
   * from the newest eval and stops at the first promotable one, so it reads no older eval (nor its row
   * samples). `model_artifacts` is joined INSIDE the subquery: from outside it, the planner cannot tell
   * how many formats pass the filter, and sorts every eval instead. The pairs travel as one JSON parameter, whatever their number.
   */
  private newestPromotable(
    columns: typeof VERDICT_COLUMNS | ReturnType<typeof getTableColumns<typeof modelEvals>>,
    tenantId: number,
    pairs: readonly EvalPair[],
  ): Promise<Row[]> {
    const newest = this.db
      .select(columns as typeof VERDICT_COLUMNS)
      .from(modelEvals)
      .innerJoin(modelArtifacts, eq(modelArtifacts.id, modelEvals.artifactId))
      .where(and(
        eq(modelEvals.tenantId, tenantId),
        sql`${modelEvals.artifactId} = wanted."artifactId"`,
        sql`${modelEvals.datasetId} = wanted."datasetId"`,
        promotable,
        or(sql`${modelArtifacts.format} <> 'lora-adapter'`, and(
          or(
            sql`${modelArtifacts.manifest} ->> 'optimization' IS DISTINCT FROM 'true'`,
            sql`${modelEvals.scored} AND ${modelEvals.metrics} ->> 'optimizationVerdict' = 'review'`,
          ),
          notExists(vetoRows(this.db, tenantId, sql`wanted."artifactId"`)),
        )),
      ))
      .orderBy(desc(modelEvals.createdAt))
      .limit(1)
      .as('newest');
    const keys = Object.keys(columns) as Array<keyof typeof columns>;
    return this.db
      .select(Object.fromEntries(keys.map((key) => [key, newest[key]])) as unknown as typeof VERDICT_COLUMNS)
      .from(sql`jsonb_to_recordset(${JSON.stringify(pairs)}::jsonb) AS wanted("artifactId" uuid, "datasetId" text)`)
      .innerJoinLateral(newest, sql`true`) as unknown as Promise<Row[]>;
  }
}
