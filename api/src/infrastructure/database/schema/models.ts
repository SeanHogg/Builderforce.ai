/**
 * Schema — Models: the Own Model registry (docs/specs/own-model.md §3).
 *
 * A tenant model (the named, routable registration), the immutable model artifacts it serves, their
 * evals, and the in-flight chunked artifact uploads. Split out of `agents.ts` so the registry can be
 * reviewed on its own.
 *
 * CROSS-MODULE REFERENCES ARE PLAIN IDS. Per PRD 20 §3 a reference into another schema module is a
 * plain column with no Drizzle `.references()`; its FOREIGN KEY lives in the migration that created
 * it (0211, 1422, 1425), where referential integrity belongs. Each such column says so. References
 * inside this module, and the tenancy/actor anchors (`tenants`, `users`), stay declared.
 */
import {
  AnyPgColumn,
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { tenants, users } from './identity';

/**
 * tenant_models — the tenant "LLM" object (migration 0211). A reusable, named
 * bundle of { base model + system prompt + params (+ optional persona / BYO key /
 * future trained model) } that any cloud agent, on-prem host, or the Designer can
 * select by ref `tenant_model:<slug>`. `providerKey` names the provider whose BYO
 * key to route through (tenant_llm_provider_keys is keyed by (tenant_id, provider),
 * no surrogate id). Since 1422 the model's weights are `artifactId` → `model_artifacts`
 * (docs/specs/own-model.md §3): a tenant model is the named, routable registration of one
 * artifact, plus prompt and params. `live` + `projectId` mark a Project Evermind
 * registration (one per project).
 */
export const tenantModels = pgTable('tenant_models', {
  id:              uuid('id').primaryKey().defaultRandom(),
  tenantId:        integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  name:            varchar('name', { length: 255 }).notNull(),
  slug:            varchar('slug', { length: 255 }).notNull(),
  /** A model id from the curated pool; NULL = run on the tenant/plan default base. */
  baseModel:       text('base_model'),
  systemPrompt:    text('system_prompt'),
  /** { temperature?, reasoning?, top_p?, ... } applied at run time. */
  params:          jsonb('params').notNull().default(sql`'{}'::jsonb`),
  /** `marketplace_personas.id` (agents.ts). A plain id: the FK (ON DELETE SET NULL) is declared in migration 0211. */
  personaId:       uuid('persona_id'),
  /** Provider name whose BYO key to route through (e.g. 'anthropic'); NULL = managed. */
  providerKey:     text('provider_key'),
  /** @deprecated (1422) An Evermind R2 ref. Replaced by `artifactId`; still read for rows the
   *  backfill did not reach and dropped in the Own Model contract push. */
  trainedModelRef: text('trained_model_ref'),
  /** The artifact this model serves (1422). Its format picks the serving path. */
  artifactId:      uuid('artifact_id').references((): AnyPgColumn => modelArtifacts.id, { onDelete: 'set null' }),
  /** A Project Evermind registration whose artifact moves forward on each merge (1422). */
  live:            boolean('live').notNull().default(false),
  /** `projects.id` (delivery.ts). A plain id: the FK (ON DELETE CASCADE) is declared in migration 1422. */
  projectId:       bigint('project_id', { mode: 'number' }),
  visibility:      varchar('visibility', { length: 16 }).notNull().default('tenant'),
  createdBy:       varchar('created_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
  createdAt:       timestamp('created_at').notNull().defaultNow(),
  updatedAt:       timestamp('updated_at').notNull().defaultNow(),
}, (t) => ({
  uqSlug:   uniqueIndex('uq_tenant_models_slug').on(t.tenantId, t.slug),
  uqLiveProject: uniqueIndex('uq_tenant_models_live_project').on(t.tenantId, t.projectId).where(sql`${t.live}`),
  /** Routing's candidates: the tenant's role-opted models that name an artifact, newest first (1431; the read's own predicate). */
  byRoutable: index('idx_tenant_models_routable').on(t.tenantId, t.updatedAt.desc())
    .where(sql`${t.artifactId} IS NOT NULL AND (jsonb_typeof(${t.params} -> 'roles') = 'array' OR jsonb_typeof(${t.params}) = 'string')`),
}));

/**
 * model_artifacts — one immutable model artifact of ANY format (1422, docs/specs/own-model.md §3).
 * `format` is `ArtifactFormat` registry data (@builderforce/model-artifact). The files live in R2
 * under `r2Prefix` (`models/<tenantId>/<artifactId>` for new uploads; legacy prefixes for
 * backfilled rows).
 *
 * 3NF: the COLUMNS are the single source of format, architecture, base, adapter-of, license and
 * provenance. The stored `manifest` jsonb holds ONLY what has no column — the file list
 * (`{ files: [{ path, sha256, bytes, digestAlg? }] }`, plus a backfill marker). The
 * `ArtifactManifest` a read returns is DERIVED from the columns at read time by the one mapping
 * function in `infrastructure/modelArtifacts/artifactManifestColumns.ts`.
 */
export const modelArtifacts = pgTable('model_artifacts', {
  id:              uuid('id').primaryKey().defaultRandom(),
  tenantId:        integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  format:          varchar('format', { length: 24 }).notNull(),
  architecture:    text('architecture'),
  baseArtifactId:  uuid('base_artifact_id').references((): AnyPgColumn => modelArtifacts.id, { onDelete: 'set null' }),
  baseHfRepo:      text('base_hf_repo'),
  baseRevision:    text('base_revision'),
  baseFingerprint: text('base_fingerprint'),
  adapterOf:       uuid('adapter_of').references((): AnyPgColumn => modelArtifacts.id, { onDelete: 'set null' }),
  r2Prefix:        text('r2_prefix').notNull(),
  manifest:        jsonb('manifest').notNull(),
  license:         text('license'),
  /** `ide_training_jobs.id` (agents.ts). A plain id: the FK (ON DELETE SET NULL) is declared in migration 1422. */
  sourceJobId:     text('source_job_id'),
  /** `ide_datasets.id` (agents.ts). A plain id: the FK (ON DELETE SET NULL) is declared in migration 1422. */
  sourceDatasetId: text('source_dataset_id'),
  datasetDigest:   text('dataset_digest'),
  /** The Own Model journey trace (own-model.md §4a); every span of this artifact carries it. */
  traceId:         varchar('trace_id', { length: 32 }),
  createdBy:       varchar('created_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
  createdAt:       timestamp('created_at').notNull().defaultNow(),
}, (t) => ({
  byTenantCreated: index('idx_model_artifacts_tenant_created').on(t.tenantId, t.createdAt),
  byTrace:         index('idx_model_artifacts_trace').on(t.traceId),
  uqPrefix:        uniqueIndex('uq_model_artifacts_prefix').on(t.tenantId, t.r2Prefix),
}));

/** model_evals — one eval run per (artifact, dataset, engine): the `EvalSummary` columns (1422). */
export const modelEvals = pgTable('model_evals', {
  id:               uuid('id').primaryKey().defaultRandom(),
  tenantId:         integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  artifactId:       uuid('artifact_id').notNull().references(() => modelArtifacts.id, { onDelete: 'cascade' }),
  /** `ide_datasets.id` (agents.ts). A plain id: the FK (ON DELETE SET NULL) is declared in migration 1422. */
  datasetId:        text('dataset_id'),
  suite:            varchar('suite', { length: 24 }).notNull().default('held-out'),
  engine:           varchar('engine', { length: 24 }).notNull(),
  scored:           boolean('scored').notNull(),
  rows:             integer('rows').notNull(),
  metrics:          jsonb('metrics').notNull(),
  artifactDigest:   text('artifact_digest').notNull(),
  transcriptDigest: text('transcript_digest'),
  traceId:          varchar('trace_id', { length: 32 }),
  /**
   * Who ran the eval (1426): `server` (an in-Worker engine loaded and scored the bytes) or
   * `client` (a posted `EvalSummary`). NULL = a row written before 1426. The promotion gate reads a
   * client eval only for a format with no server eval engine (`acceptsClientEval`).
   */
  source:           varchar('source', { length: 8 }),
  /**
   * The full `EvaluationRecord` a client posted with its summary (1438): the versioned account of
   * the run — artifact/base/adapter digests, split seed and ratio, engine/backend/evaluator
   * versions, hardware, per-arm metrics, decision. NULL on a server eval, a summary-only client
   * eval, or a row from before 1438. Written only after `evaluationRecordProblems` passes and the
   * record's digests bind to this row's artifact.
   */
  record:           jsonb('record'),
  createdAt:        timestamp('created_at').notNull().defaultNow(),
}, (t) => ({
  /** The newest eval of an (artifact, dataset) pair (1431). */
  byLatest: index('idx_model_evals_latest').on(t.artifactId, t.datasetId, t.createdAt.desc()),
}));

/**
 * model_artifact_uploads — one in-flight CHUNKED artifact upload (1425): an R2 multipart upload per
 * file, under the prefix of the artifact id chosen up front. Immutable once created; the row and
 * its parts go when the upload completes (→ a `model_artifacts` row) or is aborted.
 * `files` is the declared file list `[{ path, bytes, key, multipartUploadId, contentType }]`.
 */
export const modelArtifactUploads = pgTable('model_artifact_uploads', {
  id:              uuid('id').primaryKey().defaultRandom(),
  tenantId:        integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  /** The id the completed artifact gets; its R2 prefix is `models/<tenantId>/<artifactId>`. */
  artifactId:      uuid('artifact_id').notNull(),
  format:          varchar('format', { length: 24 }).notNull(),
  /**
   * The notebook job whose token opened it; only that job's token may continue it.
   * `ide_training_jobs.id` (agents.ts). A plain id: the FK (ON DELETE CASCADE) is declared in migration 1425.
   */
  jobId:           text('job_id'),
  files:           jsonb('files').notNull(),
  architecture:    text('architecture'),
  license:         text('license'),
  adapterOf:       uuid('adapter_of'),
  baseArtifactId:  uuid('base_artifact_id'),
  baseHfRepo:      text('base_hf_repo'),
  baseRevision:    text('base_revision'),
  baseFingerprint: text('base_fingerprint'),
  traceId:         varchar('trace_id', { length: 32 }),
  createdBy:       varchar('created_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
  createdAt:       timestamp('created_at').notNull().defaultNow(),
  /**
   * Set by the ONE complete that claimed the upload (1426, an atomic `UPDATE … WHERE completing_at
   * IS NULL`). A concurrent complete finds it set and answers 409 without touching the bytes.
   */
  completingAt:    timestamp('completing_at'),
  /**
   * When the newest part landed (1426), written in the SAME statement as the part insert. The stale
   * sweep judges idleness from `coalesce(last_part_at, created_at)` on this row, so its claim
   * re-checks a row the part has already written.
   */
  lastPartAt:      timestamp('last_part_at'),
}, (t) => ({
  byTenantCreated: index('idx_model_artifact_uploads_tenant_created').on(t.tenantId, t.createdAt),
}));

/** model_artifact_upload_parts — one uploaded part of one file of a chunked upload (1425). */
export const modelArtifactUploadParts = pgTable('model_artifact_upload_parts', {
  uploadId:   uuid('upload_id').notNull().references(() => modelArtifactUploads.id, { onDelete: 'cascade' }),
  filePath:   text('file_path').notNull(),
  partNumber: integer('part_number').notNull(),
  etag:       text('etag').notNull(),
  /**
   * sha256 of this part's bytes (lowercase hex): the part's integrity, verified on arrival, and — in
   * order — the input of the file's `sha256-parts-32MiB` digest (`compositePartDigest`) at complete.
   */
  sha256:     varchar('sha256', { length: 64 }).notNull(),
  bytes:      bigint('bytes', { mode: 'number' }).notNull(),
  /** Part 1 only: the file's first bytes (base64), for the format validator at complete. */
  headerB64:  text('header_b64'),
  writerId:   uuid('writer_id'),
  createdAt:  timestamp('created_at').notNull().defaultNow(),
}, (t) => ({
  pk: primaryKey({ columns: [t.uploadId, t.filePath, t.partNumber] }),
}));
