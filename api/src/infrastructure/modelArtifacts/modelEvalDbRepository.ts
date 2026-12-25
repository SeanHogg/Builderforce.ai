/**
 * Drizzle implementation of the `ModelEvalRepository` port: every query against `model_evals`
 * (migrations 1422, 1426). Every read is tenant-scoped.
 *
 * The promotable filter (`latestFor`, `latestForMany`) is `evalIsPromotable`
 * (promotionGate.ts) in SQL: a server eval, or a client eval of a format no server engine can
 * evaluate (`CLIENT_EVAL_FORMATS`). A pre-1426 row with no `source` counts by its engine.
 */
import { and, desc, eq, getTableColumns, inArray, or, sql, type SQL } from 'drizzle-orm';
import { CLIENT_EVAL_FORMATS, SERVER_EVAL_ENGINES, type EngineId, type EvalSource } from '@builderforce/model-artifact';
import type { Db } from '../database/connection';
import { modelArtifacts, modelEvals } from '../database/schema';
import {
  evalPairKey,
  type EvalPair,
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
    createdAt: row.createdAt,
  };
}

/** The eval's source, a pre-1426 row's inferred from its engine. */
const effectiveSource = sql`coalesce(${modelEvals.source}, CASE WHEN ${inArray(modelEvals.engine, [...SERVER_EVAL_ENGINES])} THEN 'server' ELSE 'client' END)`;

/** The promotable filter; the query joins `model_artifacts` for the format. */
const promotable: SQL = or(sql`${effectiveSource} = 'server'`, inArray(modelArtifacts.format, [...CLIENT_EVAL_FORMATS]))!;

/** The row without its per-row samples (`latestForMany`): dropped in SQL, so they never cross the wire. */
const WITHOUT_ROW_SCORES = { ...getTableColumns(modelEvals), metrics: sql<unknown>`${modelEvals.metrics} - 'rowScores'` };

export class ModelEvalDbRepository implements ModelEvalRepository {
  constructor(private readonly db: Db) {}

  async insert(record: NewModelEvalRecord): Promise<ModelEvalRecord> {
    const [row] = await this.db.insert(modelEvals).values(record).returning();
    if (!row) throw new Error('model_evals insert returned no row');
    return recordOf(row);
  }

  async latestFor(tenantId: number, artifactId: string, datasetId: string): Promise<ModelEvalRecord | null> {
    const [row] = await this.newestPromotable(getTableColumns(modelEvals), tenantId, [artifactId], [datasetId]);
    return row ? recordOf(row) : null;
  }

  async latestForMany(tenantId: number, pairs: readonly EvalPair[]): Promise<Map<string, ModelEvalRecord>> {
    const out = new Map<string, ModelEvalRecord>();
    if (pairs.length === 0) return out;
    const wanted = new Set(pairs.map(evalPairKey));
    const artifactIds = [...new Set(pairs.map((p) => p.artifactId))];
    const datasetIds = [...new Set(pairs.map((p) => p.datasetId))];
    // ONE query: the newest promotable row per (artifact, dataset); the pair filter is exact
    // in memory, the SQL narrows by both id sets.
    const rows = await this.newestPromotable(WITHOUT_ROW_SCORES, tenantId, artifactIds, datasetIds);
    for (const row of rows) {
      if (!row.datasetId) continue;
      const key = evalPairKey({ artifactId: row.artifactId, datasetId: row.datasetId });
      if (wanted.has(key)) out.set(key, recordOf(row));
    }
    return out;
  }

  /** THE verdict query: the newest promotable row per (artifact, dataset) of the two id sets. */
  private newestPromotable(
    columns: typeof WITHOUT_ROW_SCORES | ReturnType<typeof getTableColumns<typeof modelEvals>>,
    tenantId: number,
    artifactIds: readonly string[],
    datasetIds: readonly string[],
  ): Promise<Row[]> {
    return this.db
      .selectDistinctOn([modelEvals.artifactId, modelEvals.datasetId], columns)
      .from(modelEvals)
      .innerJoin(modelArtifacts, eq(modelArtifacts.id, modelEvals.artifactId))
      .where(and(
        eq(modelEvals.tenantId, tenantId),
        inArray(modelEvals.artifactId, [...artifactIds]),
        inArray(modelEvals.datasetId, [...datasetIds]),
        promotable,
      ))
      .orderBy(modelEvals.artifactId, modelEvals.datasetId, desc(modelEvals.createdAt)) as Promise<Row[]>;
  }
}
