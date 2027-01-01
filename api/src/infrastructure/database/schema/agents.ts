/**
 * Schema — Agents & runtime, owned by **the platform** (PRD 20 §3).
 *
 * Root entity `agent`. 75 source tables in → 40 out.
 *
 * Merged from `runtime.ts` and `llm.ts`. A model, a provider, a routing decision
 * and the execution that used them are one bounded context — the split ran through
 * the middle of every question worth asking ("why did this run cost that much"),
 * and `work ↔ runtime` was one of the import cycles the boundary guard baselined.
 */

import type { RunBlocker } from '@builderforce/agent-tools/run-guards';
import {
  AnyPgColumn,
  bigint,
  bigserial,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  real,
  serial,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { brainChats, knowledgeDocuments } from './canvas';
import { agentHostDirectoryStatusEnum, agentHostStatusEnum, agentTypeEnum, artifactTypeEnum, assignmentScopeEnum, executionStatusEnum, managedAgentHostRequestStatusEnum, objects, pricingModelEnum, tsvector, vector, workflowStatusEnum, workflowTypeEnum } from './kernel';
import {
  boards,
  projectFacts,
  projectRepositories,
  projects,
  pullRequests,
  qaCredentials,
  qaTargets,
  qaTests,
  specs,
  swimlanes,
  tasks,
} from './delivery';
import { segments, tenants, users } from './identity';
import { integrationCredentials } from './platform';
import type { ColumnClassification, DatasetUsePolicy } from '@builderforce/creation-canvas-contract';

// ═══ from runtime.ts ═══
/**
 * Schema — runtime context.
 *
 * Split out of the single 7,500-line `schema.ts`, which held all 322 tables
 * in one file and was the largest source file in the repo by a factor of three.
 * `schema.ts` is now a barrel that re-exports every context, so nothing that
 * imports from it had to change.
 *
 * Imports between context modules are circular by nature — a task references a
 * project, a project references a tenant, and ownership runs in both directions
 * across contexts. That is safe here because EVERY table→table reference sits
 * inside a lazy callback (`references(() => other.id)`, and the index /
 * primaryKey builders), so no cross-module value is dereferenced while the
 * modules are still evaluating. `schema.tables.test.ts` renders SQL for every
 * exported table to keep that guarantee honest.
 */


// ---------------------------------------------------------------------------
// Marketplace tables
// ---------------------------------------------------------------------------

export const marketplaceSkills = pgTable('marketplace_skills', {
  id:           serial('id').primaryKey(),
  name:         varchar('name', { length: 255 }).notNull(),
  slug:         varchar('slug', { length: 255 }).notNull().unique(),
  description:  text('description'),
  authorId:     varchar('author_id', { length: 36 }).notNull().references(() => users.id, { onDelete: 'cascade' }),
  category:     varchar('category', { length: 100 }).notNull(),
  tags:         text('tags'),
  version:      varchar('version', { length: 50 }).notNull().default('1.0.0'),
  readme:       text('readme'),
  iconUrl:      varchar('icon_url', { length: 500 }),
  repoUrl:      varchar('repo_url', { length: 500 }),
  downloads:    integer('downloads').notNull().default(0),
  likes:        integer('likes').notNull().default(0),
  published:    boolean('published').notNull().default(false),
  /** Price in USD cents (0 = free). Stored as integer cents to avoid floating point. */
  priceCents:   integer('price_cents').notNull().default(0),
  pricingModel: pricingModelEnum('pricing_model').notNull().default('flat_fee'),
  priceUnit:    varchar('price_unit', { length: 100 }),
  searchVector: tsvector('search_vector'),
  /** Optional Agent Skills frontmatter (migration 1259) — see `SkillManifestRecord`. */
  manifest:     jsonb('manifest'),
  createdAt:    timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:    timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});


/**
 * Unified artifact likes — tracks likes for any artifact type (skill, persona, content).
 */
export const artifactLikes = pgTable('artifact_likes', {
  userId:        varchar('user_id', { length: 36 }).notNull().references(() => users.id, { onDelete: 'cascade' }),
  artifactType:  artifactTypeEnum('artifact_type').notNull(),
  artifactSlug:  varchar('artifact_slug', { length: 255 }).notNull(),
  createdAt:     timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.userId, t.artifactType, t.artifactSlug] }),
]);


/**
 * Managed AgentHost hosting requests — tenants who want Builderforce to host their BuilderForce Agents instance.
 * Billed per hosted AgentHost add-on (the price is in the published pricing document).
 */
export const managedAgentHostRequests = pgTable('managed_agent_host_requests', {
  id:           serial('id').primaryKey(),
  tenantId:     integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  status:       managedAgentHostRequestStatusEnum('status').notNull().default('pending'),
  agentHostName:     varchar('agent_host_name', { length: 255 }).notNull(),
  region:       varchar('region', { length: 100 }).notNull().default('us-east'),
  notes:        text('notes'),
  provisionedAt: timestamp('provisioned_at'),
  agentHostId:       integer('agent_host_id'),   // set once provisioned and linked to a AgentHost record
  createdAt:    timestamp('created_at').notNull().defaultNow(),
  updatedAt:    timestamp('updated_at').notNull().defaultNow(),
});


/**
 * Standing human guidance the AI Manager honors on every pass — the persisted output
 * of a "coaching session" (Manager-tab box or the manager.coach chat tool). A row
 * scoped to one project applies to that project's passes; project_id NULL applies
 * tenant-wide (a manager that manages the whole tenant). See migration 0327.
 */
export const managerDirectives = pgTable('manager_directives', {
  id:         uuid('id').primaryKey().defaultRandom(),
  tenantId:   integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectId:  bigint('project_id', { mode: 'number' }).references(() => projects.id, { onDelete: 'cascade' }),
  directive:  text('directive').notNull(),
  status:     varchar('status', { length: 16 }).notNull().default('active'),
  createdBy:  varchar('created_by', { length: 36 }),
  source:     varchar('source', { length: 16 }).notNull().default('coach'),
  createdAt:  timestamp('created_at').notNull().defaultNow(),
  expiresAt:  timestamp('expires_at'),
}, (t) => ({
  byScope: index('idx_manager_directives_scope').on(t.tenantId, t.projectId, t.status),
}));


/**
 * Audit feed of every decision the manager took (ranked, assigned, scored, merged,
 * flagged…). Backs the Manager surface "activity" list so a human can see — and
 * trust — exactly what the AI manager did and why.
 */
export const managerActions = pgTable('manager_actions', {
  id:         uuid('id').primaryKey().defaultRandom(),
  tenantId:   integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectId:  bigint('project_id', { mode: 'number' }).notNull().references(() => projects.id, { onDelete: 'cascade' }),
  /** The ticket the action was about (null for project-wide actions like a re-rank). */
  taskId:     integer('task_id').references(() => tasks.id, { onDelete: 'set null' }),
  /**
   * The PULL REQUEST the action was about (0383) — the key the PR loop's ceilings and
   * its least-recently-worked rotation are counted on.
   *
   * NOT `task_id`, which is what 0381 used and what made the ceilings unenforceable:
   * `pull_requests.task_id` is nullable, so an orphan PR's actions could never be
   * counted back to it (`NULL = NULL` is never true in a join) and every guard written
   * `pr.taskId != null && …` skipped it outright. Measured on project 11: one PR
   * journalled `merge_failed` with `attempt: 1` six times in thirty minutes, forever,
   * while its NULL `last_acted_at` pinned it to the front of a NULLS-FIRST rotation.
   * It is also the right key on its own terms — a replacement PR must not inherit the
   * retired one's refusals.
   */
  prId:       uuid('pr_id').references(() => pullRequests.id, { onDelete: 'set null' }),
  /** The board task that REPRESENTS the manual manager run this decision belongs to
   *  (0286). Set for actions taken during a "Run manager now" pass so the run task can
   *  show exactly what it changed; null for cron-sweep decisions (feed-only). */
  runTaskId:  integer('run_task_id').references(() => tasks.id, { onDelete: 'set null' }),
  /** 'prioritize' | 'assign' | 'score_value' | 'dispatch' | 'merge_pr' | 'close_pr' |
   *  'sync_pr' | 'flag' (a required check is unmet — written only when the verdict
   *  CHANGES) | 'coordinate' (the manager staffed a flagged ticket's missing
   *  role/reviewer) | 'merge_blocked' (0363: the PR is ready but the effective policy
   *  withholds merge authority — written once per PR, not once per pass) |
   *  'triage' (0367: a stalled ticket was diagnosed and its remedy applied) |
   *  'escalate' (0367: the manager's own remedy stopped working and a human is needed) |
   *  'merge_failed' (0381: the PROVIDER refused the merge — its own type because the
   *  merge ceiling COUNTS these, and a refusal buried in 'flag' cannot be counted) |
   *  'pr_conflict' (0381: the branch conflicts with its base — its own type because it
   *  is the only record that the PR loop touched a conflicting PR, and the
   *  least-recently-worked rotation orders by exactly that). */
  actionType: varchar('action_type', { length: 24 }).notNull(),
  summary:    text('summary').notNull(),
  /** Structured JSON payload for drill-in. */
  detail:     text('detail'),
  createdAt:  timestamp('created_at').notNull().defaultNow(),
}, (t) => ({
  byFeed: index('idx_manager_actions_feed').on(t.tenantId, t.projectId, t.createdAt),
  byRunTask: index('idx_manager_actions_run_task').on(t.runTaskId),
}));


/**
 * ONE ROW PER MANAGER PASS (migration 1082) — the pass's outcome as DATA.
 *
 * `finalizeManagerRunTask` rendered the whole {@link ManagerRunSummary} into
 * `tasks.description` ("Scored 0 · ranked 300 · assigned 0 · …") and stored nothing
 * else, so the frontend had to regex that sentence back apart
 * (`managerDiagnostics.parsePassCounters`) to detect the manager's single most
 * load-bearing failure: a pass that COMPLETES and changes nothing. A UI string was
 * being used as a wire format — it degraded silently on any rewording — and no query
 * could answer "how many passes actually scored anything this month?".
 *
 * The counters live in one `summary` jsonb because the set grows with every new stage
 * (six were added across four passes) and a migration per counter is exactly the
 * friction that would push the next one back into the prose. The two facts that are
 * QUERIED — did it finish, did it change anything — are real indexed columns.
 *
 * The sentence stays on the run card. It is good for a human reading that card; it
 * simply stops being the only copy.
 */
export const managerRuns = pgTable('manager_runs', {
  id:         uuid('id').primaryKey().defaultRandom(),
  tenantId:   integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  segmentId:  uuid('segment_id').references(() => segments.id, { onDelete: 'cascade' }),
  projectId:  bigint('project_id', { mode: 'number' }).notNull().references(() => projects.id, { onDelete: 'cascade' }),
  /** The "Backlog management pass" card this row closes — UNIQUE, so a retried
   *  finalize upserts rather than writing a second row for one pass. */
  runTaskId:  integer('run_task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  /** The pass finished, as opposed to ending early. */
  ok:         boolean('ok').notNull().default(true),
  /** The pass CHANGED something. The one question the regex existed to answer. */
  changed:    boolean('changed').notNull().default(false),
  /** Stages shed for wall-clock budget, comma-joined; empty on a complete pass. */
  shedStages: text('shed_stages'),
  /** The full `ManagerRunSummary`, verbatim. */
  summary:    jsonb('summary').notNull().default({}),
  createdAt:  timestamp('created_at').notNull().defaultNow(),
}, (t) => ({
  byProject: index('idx_manager_runs_project_created').on(t.tenantId, t.projectId, t.createdAt),
}));


/**
 * The AI Manager's STUCK-TICKET REGISTER (0367) — one open row per stalled ticket.
 *
 * `manager_actions` above records what the manager DID; this records what it is stuck
 * ON, and — the part that matters — whether its own fix is working. `attempts` counts
 * consecutive applications of `remedy` that did NOT move the ticket (measured by
 * comparing the live status against `observedStatus`), and at the ceiling the remedy
 * converts to `escalate_human`. That ceiling is the generalised fix for the merge
 * livelock this table's migration documents: a remedy nobody checks is a retry storm.
 */
export const managerStallWatch = pgTable('manager_stall_watch', {
  id:             uuid('id').primaryKey().defaultRandom(),
  tenantId:       integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectId:      bigint('project_id', { mode: 'number' }).notNull().references(() => projects.id, { onDelete: 'cascade' }),
  taskId:         integer('task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  /** {@link ../../application/manager/stallTriage.StallCause}. */
  cause:          varchar('cause', { length: 32 }).notNull(),
  /** {@link ../../application/manager/stallTriage.StallRemedy}. */
  remedy:         varchar('remedy', { length: 32 }).notNull(),
  detail:         text('detail').notNull(),
  /** The ticket's status when the remedy was last applied — how "did it work?" is answered. */
  observedStatus: varchar('observed_status', { length: 32 }).notNull(),
  attempts:       integer('attempts').notNull().default(0),
  idleMs:         bigint('idle_ms', { mode: 'number' }).notNull().default(0),
  firstSeenAt:    timestamp('first_seen_at').notNull().defaultNow(),
  lastSeenAt:     timestamp('last_seen_at').notNull().defaultNow(),
  lastAttemptAt:  timestamp('last_attempt_at'),
  escalatedAt:    timestamp('escalated_at'),
  resolvedAt:     timestamp('resolved_at'),
  createdAt:      timestamp('created_at').notNull().defaultNow(),
  updatedAt:      timestamp('updated_at').notNull().defaultNow(),
}, (t) => ({
  byOpen: index('idx_manager_stall_watch_open').on(t.tenantId, t.projectId, t.resolvedAt, t.idleMs),
  byEscalated: index('idx_manager_stall_watch_escalated').on(t.tenantId, t.escalatedAt),
}));

/**
 * SYSTEMIC findings (0373) — a stall CAUSE the manager has concluded is a platform
 * problem rather than N independent tickets, plus the one ticket it filed for it.
 *
 * The per-ticket register (`manager_stall_watch`) answers "what is stuck?". This
 * answers the question that outranks it once a cohort gets large: "these 313 tickets
 * are not 313 problems — what is the ONE thing wrong?" See
 * {@link ../../application/manager/systemicDiagnosis}.
 */
export const managerSystemicFindings = pgTable('manager_systemic_findings', {
  id:            uuid('id').primaryKey().defaultRandom(),
  tenantId:      integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectId:     bigint('project_id', { mode: 'number' }).notNull().references(() => projects.id, { onDelete: 'cascade' }),
  /** {@link ../../application/manager/stallTriage.StallCause}. */
  cause:         varchar('cause', { length: 32 }).notNull(),
  ticketCount:   integer('ticket_count').notNull().default(0),
  summary:       text('summary').notNull(),
  remediation:   text('remediation').notNull(),
  /** 'ai' when a model produced it, 'heuristic' when the deterministic fallback did. */
  source:        varchar('source', { length: 16 }).notNull().default('ai'),
  createdTaskId: integer('created_task_id').references(() => tasks.id, { onDelete: 'set null' }),
  status:        varchar('status', { length: 16 }).notNull().default('open'),
  firstSeenAt:   timestamp('first_seen_at').notNull().defaultNow(),
  lastSeenAt:    timestamp('last_seen_at').notNull().defaultNow(),
  resolvedAt:    timestamp('resolved_at'),
  createdAt:     timestamp('created_at').notNull().defaultNow(),
  updatedAt:     timestamp('updated_at').notNull().defaultNow(),
}, (t) => ({
  byLookup: index('idx_manager_systemic_lookup').on(t.tenantId, t.projectId, t.status, t.lastSeenAt),
}));

/**
 * LEGACY numeric agents table — PRD 39 push 1 (migrations 1347/1348) moved every read to
 * `agent_registrations` through `legacy_agent_id` and dropped the inbound FKs. The table
 * itself is dropped in push 2 (expand/contract), and this declaration is removed in that
 * same commit; until then the table still exists, so it stays declared. Read by nothing.
 */
export const agents = pgTable('agents', {
  id:         serial('id').primaryKey(),
  tenantId:   integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  segmentId: uuid('segment_id').references(() => segments.id, { onDelete: 'cascade' }),  // DB NOT NULL via trigger (0056); optional in TS so single-mode writes need no change
  name:       varchar('name', { length: 255 }).notNull(),
  type:       agentTypeEnum('type').notNull(),
  endpoint:   varchar('endpoint', { length: 500 }).notNull(),
  apiKeyHash: varchar('api_key_hash', { length: 64 }),
  isActive:   boolean('is_active').notNull().default(true),
  config:     text('config'),
  createdAt:  timestamp('created_at').notNull().defaultNow(),
  updatedAt:  timestamp('updated_at').notNull().defaultNow(),
});


/**
 * Canonical registry for callable agents, independent of their implementation.
 * `framework` describes what built the agent; `protocol` describes how Builderforce
 * communicates with it. The legacy numeric `agents` table above is read by nothing
 * (PRD 39 push 1, migrations 1347/1348): reads route through `legacy_agent_id` and the
 * inbound FKs were dropped.
 */
export const agentRegistrations = pgTable('agent_registrations', {
  id:                     uuid('id').primaryKey().defaultRandom(),
  tenantId:               integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  segmentId:              uuid('segment_id').references(() => segments.id, { onDelete: 'cascade' }),
  agentHostId:            integer('agent_host_id').references(() => agentHosts.id, { onDelete: 'set null' }),
  /** The legacy numeric agent id. Kept as a plain integer compatibility reference
   *  (the FK was dropped in 1347); routes resolve old numeric refs through it. */
  legacyAgentId:          integer('legacy_agent_id').unique(),
  name:                   varchar('name', { length: 255 }).notNull(),
  framework:              varchar('framework', { length: 64 }).notNull(),
  protocol:               varchar('protocol', { length: 32 }).notNull(),
  endpoint:               text('endpoint'),
  externalAgentId:        varchar('external_agent_id', { length: 255 }),
  credentialRef:          varchar('credential_ref', { length: 255 }),
  status:                 varchar('status', { length: 16 }).notNull().default('active'),
  healthStatus:           varchar('health_status', { length: 16 }).notNull().default('unknown'),
  declaredCapabilities:   jsonb('declared_capabilities').$type<string[]>().notNull().default([]),
  discoveredCapabilities: jsonb('discovered_capabilities').$type<string[]>().notNull().default([]),
  agentCard:              jsonb('agent_card').$type<Record<string, unknown>>(),
  metadata:               jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
  registeredBy:           varchar('registered_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
  lastSeenAt:             timestamp('last_seen_at'),
  createdAt:              timestamp('created_at').notNull().defaultNow(),
  updatedAt:              timestamp('updated_at').notNull().defaultNow(),
}, (t) => ({
  byTenantStatus: index('idx_agent_registrations_tenant_status').on(t.tenantId, t.status, t.framework, t.protocol),
  byHost: index('idx_agent_registrations_host').on(t.agentHostId),
}));


/**
 * Cloud agents (the workforce "marketplace + my agents" tier). A cloud agent is
 * an `ide_agents` row with project_id NULL + tenant_id set (migration 0075). When
 * `published` it appears in the world-readable marketplace registry. Tenant-scoped
 * (NO segment_id). `id` is a client-generated UUID stored as text. Mirrors the
 * raw-SQL shape used by workforceRoutes / ideRoutes; declared here so the built-in
 * MCP catalog can reach it through Drizzle like every other domain.
 */
export const ideAgents = pgTable('ide_agents', {
  id:               varchar('id', { length: 64 }).primaryKey(),
  tenantId:         integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectId:        bigint('project_id', { mode: 'number' }).references(() => projects.id, { onDelete: 'cascade' }),
  name:             varchar('name', { length: 255 }).notNull(),
  /** Stable built-in-agent marker (e.g. 'validator', 'security'). NULL for ordinary
   *  user/marketplace agents. Decouples a built-in's IDENTITY from its display name,
   *  so `name` can be renamed freely (to feel like a teammate) while dispatch and the
   *  card's type indicator key off this instead. See migration 0289. */
  builtinKind:      varchar('builtin_kind', { length: 32 }),
  /** Explicit role keys this agent may act as (JSON string[]). NULL falls back to
   *  builtin_kind-derived + fuzzy title/skill matching — see roleCapability.ts. */
  roleKeys:         jsonb('role_keys'),
  /** The area a person gave their own agent (`AGENT_AREAS`, @builderforce/agent-world/identity). NULL: none said, or a
   *  built-in, whose area is in code (1440). */
  area:             varchar('area', { length: 16 }),
  title:            varchar('title', { length: 255 }),
  bio:              text('bio'),
  skills:           text('skills'),              // JSON string[] as text
  baseModel:        varchar('base_model', { length: 120 }),
  status:           varchar('status', { length: 16 }).notNull().default('active'),
  hireCount:        integer('hire_count').notNull().default(0),
  runtimeSupport:   varchar('runtime_support', { length: 16 }).notNull().default('cloud'),
  preferredRuntime: varchar('preferred_runtime', { length: 16 }),
  // (vestigial `engine` column dropped in migration 0321 — one engine, resolved from
  //  CURRENT_ENGINE_ID at run time, never persisted.)
  runtimeSurface:   varchar('runtime_surface', { length: 16 }),
  /** JSON PsychometricProfile (Pro) — this agent's OWN personality; null = none. Compiled at run time. */
  psychometric:     text('psychometric'),
  priceCents:       integer('price_cents').notNull().default(0),
  pricingModel:     varchar('pricing_model', { length: 24 }).notNull().default('flat_fee'),
  priceUnit:        varchar('price_unit', { length: 100 }),
  evalScore:        real('eval_score'),
  published:        boolean('published').notNull().default(false),
  /** Training job this agent was produced by (0022). */
  jobId:            text('job_id').references(() => ideTrainingJobs.id, { onDelete: 'set null' }),
  loraRank:         integer('lora_rank'),
  /** R2 key of the trained LoRA adapter artifact (0022). DEPRECATED (1422): replaced by
   *  `tenantModelId`; dropped in the Own Model contract push. */
  r2ArtifactKey:    text('r2_artifact_key'),
  /** The registered model this agent runs (1422, docs/specs/own-model.md §3) — never a raw adapter key.
   *  `tenant_models.id` (models.ts). A plain id: the FK (ON DELETE SET NULL) is declared in migration 1422. */
  tenantModelId:    uuid('tenant_model_id'),
  resumeMd:         text('resume_md'),
  // ── Local inference pipeline (0036): adapter caching + Mamba state sync ──
  packageVersion:   text('package_version').notNull().default('1.0'),
  /** Serialized Mamba SSM hidden state, synced between inference calls. */
  mambaState:       jsonb('mamba_state'),
  /** 'base' | (fine-tuned modes) — which weights an inference call should use. */
  inferenceMode:    text('inference_mode').notNull().default('base'),
  requestCount:     integer('request_count').notNull().default(0),
  lastUsedAt:       timestamp('last_used_at'),
  createdAt:        timestamp('created_at').notNull().defaultNow(),
  updatedAt:        timestamp('updated_at').notNull().defaultNow(),
});

/** Immutable snapshot of an executable definition. Generic source identity keeps
 * Workforce agents and canonical registrations on one versioning contract. */
export const agentDefinitionVersions = pgTable('agent_definition_versions', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  sourceKind: varchar('source_kind', { length: 32 }).notNull(),
  sourceRef: varchar('source_ref', { length: 128 }).notNull(),
  version: integer('version').notNull(),
  fingerprint: varchar('fingerprint', { length: 64 }).notNull(),
  definition: jsonb('definition').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (t) => ({
  sourceVersion: uniqueIndex('agent_definition_versions_tenant_id_source_kind_source_ref_version_key').on(t.tenantId, t.sourceKind, t.sourceRef, t.version),
  sourceFingerprint: uniqueIndex('agent_definition_versions_tenant_id_source_kind_source_ref_fingerprint_key').on(t.tenantId, t.sourceKind, t.sourceRef, t.fingerprint),
  bySource: index('idx_agent_definition_versions_source').on(t.tenantId, t.sourceKind, t.sourceRef, t.version),
}));

export const agentDefinitionReleases = pgTable('agent_definition_releases', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  sourceKind: varchar('source_kind', { length: 32 }).notNull(),
  sourceRef: varchar('source_ref', { length: 128 }).notNull(),
  stableVersionId: uuid('stable_version_id').notNull().references(() => agentDefinitionVersions.id, { onDelete: 'restrict' }),
  canaryVersionId: uuid('canary_version_id').references(() => agentDefinitionVersions.id, { onDelete: 'restrict' }),
  canaryPercent: integer('canary_percent').notNull().default(0),
  updatedBy: varchar('updated_by', { length: 128 }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (t) => ({ source: uniqueIndex('agent_definition_releases_tenant_id_source_kind_source_ref_key').on(t.tenantId, t.sourceKind, t.sourceRef) }));

export const agentDefinitionPromotions = pgTable('agent_definition_promotions', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  sourceKind: varchar('source_kind', { length: 32 }).notNull(),
  sourceRef: varchar('source_ref', { length: 128 }).notNull(),
  fromVersionId: uuid('from_version_id').references(() => agentDefinitionVersions.id, { onDelete: 'restrict' }),
  toVersionId: uuid('to_version_id').notNull().references(() => agentDefinitionVersions.id, { onDelete: 'restrict' }),
  action: varchar('action', { length: 16 }).notNull(),
  actorRef: varchar('actor_ref', { length: 128 }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (t) => ({ bySource: index('idx_agent_definition_promotions_source').on(t.tenantId, t.sourceKind, t.sourceRef, t.createdAt) }));


export const skills = pgTable('skills', {
  id:           serial('id').primaryKey(),
  /** @deprecated Legacy numeric owner ref; the FK was dropped in 1347. Use
   *  `agentRegistrationId`, the canonical owner link (backfilled in 1347). */
  agentId:      integer('agent_id').notNull(),
  agentRegistrationId: uuid('agent_registration_id').references(() => agentRegistrations.id, { onDelete: 'set null' }),
  /** Tenant scope (migration 1351). Inherited from `agents` until 1347 dropped that FK;
   *  nullable for the expand push, backfilled from the registration / legacy agent. */
  tenantId:     integer('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }),
  name:         varchar('name', { length: 255 }).notNull(),
  description:  text('description'),
  inputSchema:  text('input_schema'),
  outputSchema: text('output_schema'),
  createdAt:    timestamp('created_at').notNull().defaultNow(),
});


/**
 * BuilderForce Agents instances — registered BuilderForce Agents machines owned by a tenant.
 * Each instance authenticates with its own API key (not a user credential).
 * A agentHost belongs to exactly one tenant; a tenant can have many agentHosts (the mesh).
 */
export const agentHosts = pgTable('agent_hosts', {
  id:           serial('id').primaryKey(),
  tenantId:     integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  segmentId: uuid('segment_id').references(() => segments.id, { onDelete: 'cascade' }),  // DB NOT NULL via trigger (0056); optional in TS so single-mode writes need no change
  name:         varchar('name', { length: 255 }).notNull(),
  slug:         varchar('slug', { length: 255 }).notNull(),
  apiKeyHash:   varchar('api_key_hash', { length: 64 }).notNull(),
  status:       agentHostStatusEnum('status').notNull().default('active'),
  registeredBy: varchar('registered_by', { length: 36 }).references(() => users.id),
  machineName:  varchar('machine_name', { length: 255 }),
  machineIp:    varchar('machine_ip', { length: 64 }),
  rootInstallDirectory: text('root_install_directory'),
  workspaceDirectory: text('workspace_directory'),
  gatewayPort:  integer('gateway_port'),
  relayPort:    integer('relay_port'),
  tunnelUrl:    varchar('tunnel_url', { length: 500 }),
  tunnelStatus: varchar('tunnel_status', { length: 64 }),
  networkMetadata: text('network_metadata'),
  lastSeenAt:   timestamp('last_seen_at'),
  connectedAt:  timestamp('connected_at'),   // set when agentHost's upstream WS connects; null = offline
  /** Presence, written by the relay DO once on attach and once on detach (never by the heartbeat). NOT NULL since migration 1400. */
  connected:    boolean('connected').notNull().default(false),
  capabilities:         text('capabilities'),         // JSON array reported via heartbeat, e.g. '["chat","tasks","relay"]'
  declaredCapabilities: text('declared_capabilities'), // JSON array configured by user in the portal
  localPersonas:        text('local_personas'),         // JSON array of custom role definitions reported by the agentHost
  /** Per-agentHost token budget per calendar day. NULL = no per-agentHost limit (only plan-level limit applies). */
  tokenDailyLimit:      integer('token_daily_limit'),
  createdAt:    timestamp('created_at').notNull().defaultNow(),
  updatedAt:    timestamp('updated_at').notNull().defaultNow(),
});


export const executions = pgTable('executions', {
  id:           serial('id').primaryKey(),
  taskId:       integer('task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  /** @deprecated Legacy numeric agent ref; the FK was dropped in 1347. Use
   *  `agentRegistrationId`, the canonical link (backfilled in 0394). */
  agentId:      integer('agent_id'),
  agentRegistrationId: uuid('agent_registration_id').references(() => agentRegistrations.id, { onDelete: 'set null' }),
  agentHostId:       integer('agent_host_id').references(() => agentHosts.id, { onDelete: 'set null' }),
  tenantId:     integer('tenant_id').notNull().references(() => tenants.id),
  segmentId: uuid('segment_id').references(() => segments.id, { onDelete: 'cascade' }),  // DB NOT NULL via trigger (0056); optional in TS so single-mode writes need no change
  /** WHICH dispatcher started this run — `system:lane-auto`, `system:coordinator`,
   *  `manager:signoff-request:<ref>`, `<base>:lane-approver:<role>`, `user:<id>`.
   *  Read by the ticket lifecycle ledger to attribute a retry storm to the subsystem
   *  responsible. Widened 36→128 in 0368: the lane-approver paths COMPOSE this value
   *  and overflowed at any role key longer than 3 chars. Build it with
   *  `composeDispatcherLabel()`, never a raw template. */
  submittedBy:  varchar('submitted_by', { length: 128 }).notNull(),
  sessionId:    varchar('session_id', { length: 128 }),
  status:       executionStatusEnum('status').notNull().default('pending'),
  payload:      text('payload'),
  /** Authenticated initiating surface. 'agent' is governed by the tenant kill
   * switch; interactive VSIX/Brain runs remain available. */
  source:       varchar('source', { length: 16 }).notNull().default('agent'),
  result:       text('result'),
  errorMessage: text('error_message'),
  /** The typed blocker a FAILED run ended on (AE-08, migration 1373): kind, reason, evidence and next action,
   *  redacted by `createRunBlocker` before it is written. NULL for every other outcome. */
  blocker:      jsonb('blocker').$type<RunBlocker>(),
  /** Cloud agent that actually ran this execution (ide_agents.id by value, no FK).
   *  Null for gateway-default / host runs. Written at dispatch so each run's
   *  logs/telemetry scope to the agent that ran IT, not the ticket's current one. */
  cloudAgentRef: varchar('cloud_agent_ref', { length: 64 }),
  agentDefinitionVersionId: uuid('agent_definition_version_id').references(() => agentDefinitionVersions.id, { onDelete: 'restrict' }),
  /** 'live' (default) or 'rehearsal' (0372). A rehearsal drives the REAL loop through
   *  a shadow capability provider that suppresses every effect, so it needs a real
   *  execution row for audit/steering/cancel — but it must never count as delivery.
   *  Never filter on this literal: use `liveExecution()` from
   *  application/rehearsal/executionMode.ts so the predicate exists in one place. */
  mode:         varchar('mode', { length: 16 }).notNull().default('live'),
  /**
   * Did this finished run leave ANYTHING behind — a commit, a PR, a merge, or a lane
   * move (0385)? Stamped at the terminal chokepoint every cloud surface routes through
   * (`finalizeCloudRun`) from the SAME facts `finalizeLearnWeight` already grades.
   *
   * Read by the autonomy circuit breaker and its cooldown, which counted only FAILED
   * runs and therefore never armed on a board where everything completed and shipped
   * nothing: 5,931 completed runs and 10 failures in one day against 3 finished tickets,
   * one agent at 5,796 runs / 0 finished. NULL means NOT JUDGED — legacy rows and the
   * surfaces that do not route through finalize — and is treated as PRODUCTIVE, so an
   * unknown can never halt autonomy. See `runProducedOutput`.
   */
  produced:     boolean('produced'),
  /** The run that spawned this one when it is a cloud SUB-AGENT (1209); null otherwise.
   *  A child is part of its parent's run: excluded by `liveExecution()`, metered under
   *  the parent, never moves the ticket. Written only by `cloudChildRuns.ts`. */
  parentExecutionId: integer('parent_execution_id').references((): AnyPgColumn => executions.id, { onDelete: 'cascade' }),
  /** Admission order of a CLOUD run (migration 1330): `nextval('executions_cloud_admitted_seq')`, assigned by
   *  `dispatchAdmission.admitCloudRun` in the same UPDATE that marks the row cloud-bound. NULL = not (yet) a
   *  cloud run - a host run, a refused run, a legacy row. The concurrent-run cap counts and ranks by it. */
  cloudAdmittedSeq: bigint('cloud_admitted_seq', { mode: 'number' }),
  /** Monotonic lifecycle transition number. Maintained by the database trigger
   * that appends execution_lifecycle_outbox rows. */
  lifecycleVersion: integer('lifecycle_version').notNull().default(1),
  startedAt:    timestamp('started_at'),
  completedAt:  timestamp('completed_at'),
  createdAt:    timestamp('created_at').notNull().defaultNow(),
  updatedAt:    timestamp('updated_at').notNull().defaultNow(),
});

/**
 * A person's "merge into main" grant for ONE cloud run (PRD 48 §4.6, migration 1357).
 *
 * A pre-approved human merge: the PR merge sweep merges the run's pull request once its
 * security verdict passes and CI is green, overriding the project's merge settings, and
 * stamps `consumedAt`. `grantedBy` is always a person (never a run or an agent) holding the
 * in-product merge role; `reason` is required. See `application/runtime/mergeGrants.ts`.
 */
export const mergeGrants = pgTable('merge_grants', {
  id:          uuid('id').primaryKey().defaultRandom(),
  tenantId:    integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  executionId: integer('execution_id').notNull().references(() => executions.id, { onDelete: 'cascade' }),
  /** The person — nullable, SET NULL on user deletion: the audit row must outlive them. */
  grantedBy:   varchar('granted_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
  /** Their name at grant time — the audit answer that survives the user's deletion. */
  grantedByLabel: text('granted_by_label').notNull(),
  reason:      text('reason').notNull(),
  createdAt:   timestamp('created_at').notNull().defaultNow(),
  consumedAt:  timestamp('consumed_at'),
  /** Set when the grant can no longer apply (run ended without its PR, cancelled, failed, head
   *  moved, expired, granter revoked, PR closed). `voidReason` is a code the UI words. */
  voidedAt:    timestamp('voided_at'),
  voidReason:  varchar('void_reason', { length: 40 }),
  /** When the sweep last visited it — rotates the cohort so no tenant's held grants starve another's. */
  lastConsideredAt: timestamp('last_considered_at'),
}, (t) => [
  uniqueIndex('uq_merge_grants_execution').on(t.executionId),
  index('idx_merge_grants_rotation').on(t.lastConsideredAt, t.createdAt).where(sql`${t.consumedAt} IS NULL AND ${t.voidedAt} IS NULL`),
  check('chk_merge_grants_reason', sql`length(btrim(${t.reason})) > 0`),
]);

/**
 * The pull request(s) a GRANTED run itself opened, pinned to the head commit its finalize saw
 * (PRD 48 §4.6, 1357). The sweep merges only a bound PR, at that commit — never another run's PR
 * on the same ticket, never commits pushed after it. `holdCode` is the sweep's CURRENT reason for
 * holding it (null = not held).
 */
export const mergeGrantPullRequests = pgTable('merge_grant_pull_requests', {
  id:            uuid('id').primaryKey().defaultRandom(),
  tenantId:      integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  grantId:       uuid('grant_id').notNull().references(() => mergeGrants.id, { onDelete: 'cascade' }),
  pullRequestId: uuid('pull_request_id').notNull().references(() => pullRequests.id, { onDelete: 'cascade' }),
  headSha:       varchar('head_sha', { length: 64 }).notNull(),
  holdCode:      varchar('hold_code', { length: 40 }),
  createdAt:     timestamp('created_at').notNull().defaultNow(),
}, (t) => [
  uniqueIndex('uq_merge_grant_pull_requests_grant_pr').on(t.grantId, t.pullRequestId),
  index('idx_merge_grant_pull_requests_pr').on(t.tenantId, t.pullRequestId),
]);

/**
 * A cloud run parked on `ask_human`, and everything resume needs to put it back
 * (migration 0945).
 *
 * The durable surface could always resume from its own DO cursor. The container
 * and GitHub Actions surfaces cannot: each drives the whole loop inside one
 * process whose conversation lives only in that process's memory, so their pause
 * is exit-and-redispatch and the loop state has to outlive the process HERE.
 *
 * It also records where the ticket was before the pause routed it to the board's
 * needs-attention lane, so resume restores the origin lane rather than guessing.
 *
 * One row per execution (UNIQUE) — a run has at most one outstanding question.
 * Written by `pauseExecutionForQuestion`, read and deleted by
 * `resumePausedExecution`; never touched directly by a route.
 */
export const executionPauseState = pgTable('execution_pause_state', {
  id:          uuid('id').primaryKey().defaultRandom(),
  tenantId:    integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  segmentId:   uuid('segment_id').references(() => segments.id, { onDelete: 'cascade' }),
  executionId: integer('execution_id').notNull().references(() => executions.id, { onDelete: 'cascade' }),
  taskId:      integer('task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  /** 'durable' | 'container' | 'github_actions' — the surface resume dispatches to. */
  surface:     varchar('surface', { length: 16 }).notNull(),
  /** The `approvals` row (kind='question') whose answer resumes this run. */
  approvalId:  uuid('approval_id'),
  /** The lane the ticket sat in before the pause routed it away. */
  originLane:  varchar('origin_lane', { length: 120 }),
  /** The lane the pause actually moved it to; null when no move happened. */
  routedLane:  varchar('routed_lane', { length: 120 }),
  /** JSON `{ messages, writtenPaths, step }` — the exit-and-redispatch payload.
   *  Null on the durable surface, which resumes from its DO cursor. */
  loopState:   text('loop_state'),
  createdAt:   timestamp('created_at').notNull().defaultNow(),
  updatedAt:   timestamp('updated_at').notNull().defaultNow(),
});

/** Machine principal minted for exactly one execution. No secret material is stored
 * here; narrow grants and expiring delegations describe what it may request. */
export const agentRunPrincipals = pgTable('agent_run_principals', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  executionId: integer('execution_id').notNull().unique().references(() => executions.id, { onDelete: 'cascade' }),
  agentDefinitionVersionId: uuid('agent_definition_version_id').references(() => agentDefinitionVersions.id, { onDelete: 'restrict' }),
  status: varchar('status', { length: 16 }).notNull().default('active'),
  issuedBy: varchar('issued_by', { length: 128 }).notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  revokedAt: timestamp('revoked_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (t) => ({ byTenantStatus: index('idx_agent_run_principals_tenant_status').on(t.tenantId, t.status, t.expiresAt) }));

export const agentCapabilityGrants = pgTable('agent_capability_grants', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  principalId: uuid('principal_id').notNull().references(() => agentRunPrincipals.id, { onDelete: 'cascade' }),
  capability: varchar('capability', { length: 128 }).notNull(),
  resourcePattern: varchar('resource_pattern', { length: 512 }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (t) => ({ byPrincipal: index('idx_agent_capability_grants_principal').on(t.tenantId, t.principalId, t.capability) }));

export const agentCredentialDelegations = pgTable('agent_credential_delegations', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  principalId: uuid('principal_id').notNull().references(() => agentRunPrincipals.id, { onDelete: 'cascade' }),
  credentialKind: varchar('credential_kind', { length: 32 }).notNull(),
  credentialRef: varchar('credential_ref', { length: 128 }).notNull(),
  scopes: jsonb('scopes').notNull().default(sql`'[]'::jsonb`),
  expiresAt: timestamp('expires_at').notNull(),
  revokedAt: timestamp('revoked_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (t) => ({ byPrincipal: index('idx_agent_credential_delegations_principal').on(t.tenantId, t.principalId, t.expiresAt) }));

export const executionLimits = pgTable('execution_limits', {
  executionId: integer('execution_id').primaryKey().references(() => executions.id, { onDelete: 'cascade' }),
  tenantId: integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  maxFiles: integer('max_files'),
  maxRepositories: integer('max_repositories'),
  maxSpendMillicents: integer('max_spend_millicents'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (t) => ({ byTenant: index('idx_execution_limits_tenant').on(t.tenantId, t.executionId) }));

export const agentContextContributions = pgTable('agent_context_contributions', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  executionId: integer('execution_id').notNull().references(() => executions.id, { onDelete: 'cascade' }),
  sourceKind: varchar('source_kind', { length: 32 }).notNull(),
  sourceRef: varchar('source_ref', { length: 512 }),
  trustTier: varchar('trust_tier', { length: 16 }).notNull(),
  contentHash: varchar('content_hash', { length: 64 }).notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (t) => ({ byExecution: index('idx_agent_context_contributions_execution').on(t.tenantId, t.executionId, t.createdAt) }));

export const agentOutboundInspections = pgTable('agent_outbound_inspections', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  executionId: integer('execution_id').notNull().references(() => executions.id, { onDelete: 'cascade' }),
  seam: varchar('seam', { length: 32 }).notNull(),
  target: varchar('target', { length: 512 }),
  verdict: varchar('verdict', { length: 16 }).notNull(),
  reasons: jsonb('reasons').notNull().default(sql`'[]'::jsonb`),
  contentHash: varchar('content_hash', { length: 64 }).notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (t) => ({ byExecution: index('idx_agent_outbound_inspections_execution').on(t.tenantId, t.executionId, t.createdAt) }));

/**
 * Transactional execution-lifecycle outbox. Database triggers append to this
 * table in the SAME transaction as every executions insert/status transition,
 * including legacy/direct SQL writers that bypass RuntimeService.
 */
export const executionLifecycleOutbox = pgTable('execution_lifecycle_outbox', {
  id:               bigserial('id', { mode: 'number' }).primaryKey(),
  eventKey:         varchar('event_key', { length: 160 }).notNull(),
  tenantId:         integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  executionId:      integer('execution_id').notNull().references(() => executions.id, { onDelete: 'cascade' }),
  taskId:           integer('task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  projectId:        bigint('project_id', { mode: 'number' }).references(() => projects.id, { onDelete: 'set null' }),
  lifecycleVersion: integer('lifecycle_version').notNull(),
  eventType:        varchar('event_type', { length: 64 }).notNull(),
  fromStatus:       varchar('from_status', { length: 32 }),
  toStatus:         varchar('to_status', { length: 32 }).notNull(),
  submittedBy:      varchar('submitted_by', { length: 128 }).notNull(),
  agentHostId:      integer('agent_host_id').references(() => agentHosts.id, { onDelete: 'set null' }),
  cloudAgentRef:    varchar('cloud_agent_ref', { length: 64 }),
  mode:             varchar('mode', { length: 16 }).notNull().default('live'),
  payload:          jsonb('payload'),
  status:           varchar('status', { length: 16 }).notNull().default('pending'),
  attempts:         integer('attempts').notNull().default(0),
  nextAttemptAt:    timestamp('next_attempt_at').notNull().defaultNow(),
  lastError:        text('last_error'),
  processedAt:      timestamp('processed_at'),
  occurredAt:       timestamp('occurred_at').notNull().defaultNow(),
  createdAt:        timestamp('created_at').notNull().defaultNow(),
  updatedAt:        timestamp('updated_at').notNull().defaultNow(),
}, (t) => [
  uniqueIndex('idx_execution_lifecycle_outbox_event_key').on(t.eventKey),
  index('idx_execution_lifecycle_outbox_due').on(t.status, t.nextAttemptAt),
  index('idx_execution_lifecycle_outbox_execution').on(t.tenantId, t.executionId, t.id),
]);


/**
 * Durable per-execution chat/steering thread (migration 0109). A user "Send" on
 * the execution Output tab persists here so steering survives a reload and reaches
 * cloud runs (the WS echo is cross-isolate-lossy). `role='user'` rows with a null
 * `consumedAt` are PENDING steers the cloud agent loop drains on its next step;
 * `consumedAt` is stamped once ingested so a steer is delivered exactly once.
 */
export const executionMessages = pgTable('execution_messages', {
  id:          serial('id').primaryKey(),
  executionId: integer('execution_id').notNull().references(() => executions.id, { onDelete: 'cascade' }),
  tenantId:    integer('tenant_id').notNull().references(() => tenants.id),
  role:        varchar('role', { length: 16 }).notNull(),
  text:        text('text').notNull(),
  consumedAt:  timestamp('consumed_at'),
  createdAt:   timestamp('created_at').notNull().defaultNow(),
  /** Late-steer follow-up (migration 1152). A steer that lands after the run's last
   *  turn starts a follow-up run: `sentBy` is who directed it, `lateClaimedAt` is the
   *  one-shot idempotency claim, and the rest record what became of it. */
  sentBy:              varchar('sent_by', { length: 128 }),
  lateClaimedAt:       timestamp('late_claimed_at'),
  lateOutcome:         varchar('late_outcome', { length: 32 }),
  followUpExecutionId: integer('follow_up_execution_id').references(() => executions.id, { onDelete: 'set null' }),
  lateDetail:          text('late_detail'),
});


// ---------------------------------------------------------------------------
// Unified artifact assignments (skills, personas, content at any scope level)
// ---------------------------------------------------------------------------

/**
 * Assigns an artifact (skill, persona, or content) to a scope (tenant, agentHost,
 * project, or task). Precedence during resolution: task > project > agentHost > tenant.
 * scopeId holds the FK for the scope entity (tenantId / agentHostId / projectId / taskId).
 */
/**
 * A workspace's OWN skills — including the ones its agents wrote (migration 1135).
 *
 * `marketplace_skills` is the public catalogue (no tenant, human author, browser-gated
 * INSERT) and the bundled SKILL.md dirs are files in the runtime image, so neither
 * could hold a procedure a RUN discovered. This can: it is tenant-scoped, authored by
 * an execution, and inert until reviewed.
 *
 * `status` carries the whole safety property — only `approved` rows are injected into
 * a prompt, so an agent proposing a skill cannot change what other agents are told to
 * do. `originExecutionId` / `originTaskId` are plain ids with no FK (the same call
 * `tool_audit_events.execution_id` makes): they cross a domain boundary, and a cascade
 * from a deleted run would erase the provenance of an approved instruction.
 */
export const tenantSkills = pgTable('tenant_skills', {
  id:                uuid('id').primaryKey().defaultRandom(),
  tenantId:          integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  /** Narrower home when the procedure is project-specific; null = whole workspace. */
  projectId:         bigint('project_id', { mode: 'number' }),
  slug:              varchar('slug', { length: 255 }).notNull(),
  name:              varchar('name', { length: 255 }).notNull(),
  description:       text('description').notNull(),
  body:              text('body').notNull(),
  status:            varchar('status', { length: 16 }).notNull().default('draft'),
  authorKind:        varchar('author_kind', { length: 16 }).notNull().default('agent'),
  authorLabel:       varchar('author_label', { length: 255 }),
  evidence:          text('evidence'),
  originExecutionId: integer('origin_execution_id'),
  originTaskId:      integer('origin_task_id'),
  reviewedBy:        varchar('reviewed_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
  reviewedAt:        timestamp('reviewed_at'),
  reviewNote:        text('review_note'),
  /** Optional Agent Skills frontmatter (migration 1259) — see `SkillManifestRecord`. */
  manifest:          jsonb('manifest'),
  createdAt:         timestamp('created_at').notNull().defaultNow(),
  updatedAt:         timestamp('updated_at').notNull().defaultNow(),
}, (t) => [
  uniqueIndex('uq_tenant_skills_slug').on(t.tenantId, t.slug),
  index('tenant_skills_status_idx').on(t.tenantId, t.status, t.updatedAt),
]);

/**
 * The bundled files of an Agent Skills folder (migration 1259) — `scripts/`,
 * `references/`, `assets/` — beside the SKILL.md whose body lives on the owning row.
 * Exactly ONE owner, a workspace skill or a marketplace skill (CHECK
 * `skill_files_one_owner`), and the file cascades with it. Written only through
 * `application/skills/skillFileStore`, after `@builderforce/agent-skills` has checked
 * every path stays inside the folder.
 */
export const skillFiles = pgTable('skill_files', {
  id:                 uuid('id').primaryKey().defaultRandom(),
  tenantSkillId:      uuid('tenant_skill_id').references(() => tenantSkills.id, { onDelete: 'cascade' }),
  marketplaceSkillId: integer('marketplace_skill_id').references(() => marketplaceSkills.id, { onDelete: 'cascade' }),
  path:               varchar('path', { length: 512 }).notNull(),
  /** 'utf8' — text inline in `content`; 'base64' — binary bytes in R2 at `r2Key` (1262). */
  encoding:           varchar('encoding', { length: 10 }).notNull().default('utf8'),
  /** Text body; NULL for a binary asset (CHECK `skill_files_body_location`). */
  content:            text('content'),
  /** UPLOADS key of a binary asset; NULL for text. */
  r2Key:              text('r2_key'),
  /** Decoded size in bytes, text or binary. */
  sizeBytes:          integer('size_bytes').notNull(),
  createdAt:          timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const artifactAssignments = pgTable('artifact_assignments', {
  id:            serial('id').primaryKey(),
  tenantId:      integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  artifactType:  artifactTypeEnum('artifact_type').notNull(),
  artifactSlug:  varchar('artifact_slug', { length: 255 }).notNull(),
  scope:         assignmentScopeEnum('scope').notNull(),
  scopeId:       integer('scope_id').notNull(),
  assignedBy:    varchar('assigned_by', { length: 36 }).references(() => users.id),
  config:        text('config'),
  assignedAt:    timestamp('assigned_at').notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.artifactType, t.artifactSlug, t.scope, t.scopeId] }),
]);


/**
 * Canonical agent-assignment model (migration 0082). An agent is registered once
 * (tenant-scoped, identified by agentKind+agentRef) and ASSIGNED to many platform
 * aspects from one place:
 *   scope          — project | workflow | security | swimlane | brain | chat | global | workspace | canvas
 *   scopeId        — target id within that scope (project/workflow/swimlane id, creation session id for canvas…); NULL for brain/global/workspace
 *   executionScope — project | global (e.g. a workflow runs under a project, or tenant-wide)
 * This is the single source the surfaces read. Read and write it through
 * `application/agent/AgentAssignmentService.ts` (lane staffing through
 * `application/swimlane/laneAgentAssignments.ts`).
 *
 * ── PROJECT STAFFING + THE WORKSPACE IDENTITY (migration 1265) ───────────────
 * `project_agents` was folded in (1265) and dropped (1269). A project attachment is `scope = 'project'`
 * with the real `projectId` FK beside `scopeId`; an agent's tenant-wide identity (what a
 * bridged/hired workforce agent is configured through) is `scope = 'workspace'`.
 * `agentHandle` is the INTEGER id per-agent capability assignments
 * (`artifact_assignments.scope = 'agent'`) and per-agent schedules
 * (`cron_jobs.project_agent_id`) key on — folded rows kept their old project_agents id.
 *
 * ── THE SWIMLANE SCOPE IS NO LONGER ASPIRATIONAL (migration 1085) ───────────
 * `scope = 'swimlane'` was a documented value with zero rows while every reader of lane
 * staffing went to `swimlane_agent_assignments` instead — so "where is this agent
 * assigned?" had two answers depending on which table you asked. That table is folded in
 * and dropped; lane staffing lives here, keyed `scope_id = <swimlane id>`, with its
 * stage-specific columns documented below. Read it through
 * `application/swimlane/laneAgentAssignments.ts`, which is the only place the scope
 * predicate is written.
 *
 * ── AN AGENT IN A SESSION (migration 1435) ──────────────────────────────────
 * `scope = 'canvas'` is an agent's work in one creation session (`scope_id` = its id): what it
 * does (`taskTemplate`), on which `model`, and what it may touch (`access`). Read and written
 * through `application/canvas/agents/sessionAgentAssignments.ts`.
 */
export const agentAssignments = pgTable('agent_assignments', {
  id:             uuid('id').primaryKey().defaultRandom(),
  tenantId:       integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  segmentId:      uuid('segment_id').references(() => segments.id, { onDelete: 'cascade' }),
  agentKind:      varchar('agent_kind', { length: 16 }).notNull(),  // workforce | registered; canvas rows also builtin | manifest
  agentRef:       varchar('agent_ref', { length: 64 }).notNull(),
  scope:          varchar('scope', { length: 24 }).notNull(),       // project|workflow|architecture|security|swimlane|brain|global|canvas
  scopeId:        varchar('scope_id', { length: 64 }),              // target id; NULL for brain/global
  executionScope: varchar('execution_scope', { length: 16 }).notNull().default('project'),  // project|global
  role:           varchar('role', { length: 64 }).notNull().default('default'),
  // ── SCOPE-QUALIFIED STAGE COLUMNS (migration 1085) ────────────────────────
  // Null for every scope but 'swimlane' (`taskTemplate` and `model` also serve 'canvas'). A lane assignment carries stage semantics no
  // other scope has, and folding `swimlane_agent_assignments` in without them would have
  // deleted the operator's runtime choice — the very data a previous fix had to restore
  // when the drag path ignored it and sent every lane agent to the cloud.
  /** Display name of the chosen agent at assign time. */
  name:           varchar('name', { length: 255 }),
  /** The BACKPLANE the operator staffed: 'local' | 'cloud' | 'remote'. */
  runtime:        varchar('runtime', { length: 16 }),
  /** Remote `agentHosts.id` when `runtime = 'remote'`. */
  target:         varchar('target', { length: 120 }),
  taskTemplate:   text('task_template'),
  /** JSON array stored as text — the capabilities this stage requires of its agent. */
  requiredCapabilities: text('required_capabilities'),
  /** Model pinned to this stage; null = the workspace default. */
  model:          varchar('model', { length: 120 }),
  /** Order within a sequential stage. */
  position:       integer('position').notNull().default(0),
  // ── PROJECT-STAFFING COLUMNS (migration 1265) ────────────────────────────
  /** The integer handle per-agent capability assignments and schedules key on. */
  agentHandle:    serial('agent_handle').notNull(),
  /** The project a `scope = 'project'` row staffs — a real FK, so a project delete cascades. */
  projectId:      bigint('project_id', { mode: 'number' }).references(() => projects.id, { onDelete: 'cascade' }),
  /** Per-agent rules bound into every run of this agent (project or workspace row). */
  governance:     text('governance'),
  // ── SESSION COLUMN (migration 1435) ──────────────────────────────────────
  /** 'canvas' rows only: object access, ask-first tools and acceptance criteria. Shape and parsing: `application/canvas/agents/sessionAgentAccess.ts`. */
  access:         jsonb('access'),
  addedBy:        varchar('added_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
  createdAt:      timestamp('created_at').notNull().defaultNow(),
  updatedAt:      timestamp('updated_at').notNull().defaultNow(),
}, (t) => [
  // One assignment per (tenant, agent, scope, target). COALESCE collapses NULL
  // scopeId so brain/global/workspace is unique per agent+scope. Mirrors migration 0082.
  uniqueIndex('uq_agent_assignments').on(t.tenantId, t.agentKind, t.agentRef, t.scope, sql`COALESCE(${t.scopeId}, '')`),
  index('idx_agent_assignments_scope').on(t.tenantId, t.scope, t.scopeId),
  uniqueIndex('uq_agent_assignments_handle').on(t.agentHandle),
  index('idx_agent_assignments_project').on(t.tenantId, t.projectId).where(sql`${t.projectId} IS NOT NULL`),
]);


/**
 * Per-tenant marketplace agent purchases (migration 0085). One row per agent a
 * tenant has acquired from the marketplace, so the /workforce directory shows
 * purchased agents alongside owned ones and an owned agent with purchases can't
 * be deleted. `agentId` references the raw-SQL `ide_agents.id` (no FK).
 */
export const agentPurchases = pgTable('agent_purchases', {
  id:        uuid('id').primaryKey().defaultRandom(),
  tenantId:  integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  agentId:   varchar('agent_id', { length: 64 }).notNull(),
  /** Soft-delete stamp for "unhire" (migration 0101). NULL = the tenant is CURRENTLY
   *  holding the agent; a timestamp = released, but the row (and therefore the hire
   *  provenance behind any work the agent did) is kept. Every active-hire read filters
   *  on `unhired_at IS NULL`; re-hiring revives the same row by clearing it. */
  unhiredAt: timestamp('unhired_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (t) => [
  uniqueIndex('uq_agent_purchases').on(t.tenantId, t.agentId),
  index('idx_agent_purchases_agent').on(t.agentId),
]);


/**
 * Buyer feedback on a hired marketplace agent (migration 0111). One row per hire
 * (`purchase_id` is unique → re-submitting overwrites), so an owner sees how the
 * tenants who hired the agent rate it. `agentId` is denormalized off the purchase
 * for the owner-side perf rollup join (which scopes by agent, not by purchase) and
 * references the raw-SQL `ide_agents.id` (no FK, mirrors `agentPurchases`). Feeds
 * the owner-only performance surface alongside the live `executions` telemetry
 * rollup (success rate / runs / latency per hired tenant).
 */
export const agentFeedback = pgTable('agent_feedback', {
  id:         uuid('id').primaryKey().defaultRandom(),
  purchaseId: uuid('purchase_id').notNull().references(() => agentPurchases.id, { onDelete: 'cascade' }),
  agentId:    varchar('agent_id', { length: 64 }).notNull(),
  tenantId:   integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  rating:     smallint('rating').notNull(), // 1..5 (CHECK enforced in 0111)
  comment:    text('comment'),
  createdAt:  timestamp('created_at').notNull().defaultNow(),
}, (t) => [
  uniqueIndex('uq_agent_feedback_purchase').on(t.purchaseId),
  index('idx_agent_feedback_agent').on(t.agentId, t.createdAt),
]);


export const agentHostDirectories = pgTable('agent_host_directories', {
  id:           serial('id').primaryKey(),
  tenantId:     integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  segmentId: uuid('segment_id').references(() => segments.id, { onDelete: 'cascade' }),  // DB NOT NULL via trigger (0056); optional in TS so single-mode writes need no change
  agentHostId:       integer('agent_host_id').notNull().references(() => agentHosts.id, { onDelete: 'cascade' }),
  projectId:    bigint('project_id', { mode: 'number' }).references(() => projects.id, { onDelete: 'set null' }),
  absPath:      text('abs_path').notNull(),
  pathHash:     varchar('path_hash', { length: 128 }).notNull(),
  status:       agentHostDirectoryStatusEnum('status').notNull().default('pending'),
  metadata:     text('metadata'),
  errorMessage: text('error_message'),
  lastSeenAt:   timestamp('last_seen_at'),
  lastSyncedAt: timestamp('last_synced_at'),
  createdAt:    timestamp('created_at').notNull().defaultNow(),
  updatedAt:    timestamp('updated_at').notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.agentHostId, t.pathHash] }),
]);


export const agentHostDirectoryFiles = pgTable('agent_host_directory_files', {
  id:          serial('id').primaryKey(),
  tenantId:    integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  segmentId: uuid('segment_id').references(() => segments.id, { onDelete: 'cascade' }),  // DB NOT NULL via trigger (0056); optional in TS so single-mode writes need no change
  agentHostId:      integer('agent_host_id').notNull().references(() => agentHosts.id, { onDelete: 'cascade' }),
  directoryId: integer('directory_id').notNull().references(() => agentHostDirectories.id, { onDelete: 'cascade' }),
  relPath:     text('rel_path').notNull(),
  contentHash: varchar('content_hash', { length: 128 }).notNull(),
  sizeBytes:   integer('size_bytes').notNull().default(0),
  content:     text('content'),
  updatedAt:   timestamp('updated_at').notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.directoryId, t.relPath] }),
]);


// ---------------------------------------------------------------------------
// Workflows — structured execution records for orchestrated multi-step plans
// ---------------------------------------------------------------------------

export const workflows = pgTable('workflows', {
  id:           uuid('id').primaryKey(),
  tenantId:     integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  segmentId: uuid('segment_id').references(() => segments.id, { onDelete: 'cascade' }),  // DB NOT NULL via trigger (0056); optional in TS so single-mode writes need no change
  // Nullable since 0080: a workflow can target the cloud runtime instead of a
  // self-hosted agentHost (then runtime='cloud' + cloudAgentRef identifies it).
  agentHostId:       integer('agent_host_id').references(() => agentHosts.id, { onDelete: 'cascade' }),
  /** Optional project this workflow belongs to (0086). Tenant-wide when null. */
  projectId:    bigint('project_id', { mode: 'number' }).references(() => projects.id, { onDelete: 'set null' }),
  /** Source definition this run was instantiated from (0094); null for ad-hoc runs. */
  workflowDefinitionId: uuid('workflow_definition_id').references(() => workflowDefinitions.id, { onDelete: 'set null' }),
  /** Reliability linkage (0337): the incident/monitor whose event fired this run —
   *  set on event-trigger runs and on a manual runbook launched from an incident, so
   *  the incident detail can list "workflows run for this incident". Null otherwise.
   *  Plain uuids (no ORM FK) — mirrors monitors.current_incident_id; the value is only
   *  ever an equality filter and the tables are declared later in this module. */
  sourceIncidentId: uuid('source_incident_id'),
  sourceMonitorId:  uuid('source_monitor_id'),
  /** Where this run executes: 'host' (self-hosted agentHost) | 'cloud' (builderforce-hosted). */
  runtime:      varchar('runtime', { length: 16 }).notNull().default('host'),
  /** ide_agents.id of the cloud agent serving the run when runtime='cloud'. */
  cloudAgentRef: varchar('cloud_agent_ref', { length: 64 }),
  specId:       uuid('spec_id').references(() => specs.id, { onDelete: 'set null' }),
  workflowType: workflowTypeEnum('workflow_type').notNull().default('custom'),
  status:       workflowStatusEnum('status').notNull().default('pending'),
  description:  text('description'),
  createdAt:    timestamp('created_at').notNull().defaultNow(),
  completedAt:  timestamp('completed_at'),
  updatedAt:    timestamp('updated_at').notNull().defaultNow(),
  /** Archive (PRD 47 §3.3, migration 1352). NULL = active. */
  archivedAt:   timestamp('archived_at'),
});


// ---------------------------------------------------------------------------
// Workflow definitions — reusable, visually-authored agentic workflow graphs.
// The design-time template the IPAAS-style builder canvas serializes to; at run
// time it is compiled to orchestrator steps and instantiated as a `workflows`
// execution record (see workflowDefinitionRoutes + domain/workflowGraph).
// ---------------------------------------------------------------------------

export const workflowDefinitions = pgTable('workflow_definitions', {
  id:          uuid('id').primaryKey(),
  tenantId:    integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  segmentId:   uuid('segment_id').references(() => segments.id, { onDelete: 'cascade' }),  // DB NOT NULL via trigger (0056); optional in TS
  name:        varchar('name', { length: 255 }).notNull(),
  description: text('description'),
  // Project this workflow belongs to (0093). Tenant-wide (independent) when null;
  // when set, execution_scope is 'project' and runs inherit this projectId.
  projectId:   bigint('project_id', { mode: 'number' }).references(() => projects.id, { onDelete: 'set null' }),
  definition:  text('definition').notNull().default('{"nodes":[],"edges":[]}'),  // serialized WorkflowDefinition JSON
  // Run target (0080): where runs of this definition execute — manual runs, and
  // every trigger-fired run, inherit this. 'host' uses runTargetAgentHostId,
  // 'cloud' uses runTargetCloudAgentRef (an ide_agents.id).
  runTargetRuntime:     varchar('run_target_runtime', { length: 16 }).notNull().default('host'),
  runTargetAgentHostId: integer('run_target_agent_host_id').references(() => agentHosts.id, { onDelete: 'set null' }),
  runTargetCloudAgentRef: varchar('run_target_cloud_agent_ref', { length: 64 }),
  // Execution scope (0083): 'project' = runs under the bound project; 'global' = tenant-wide.
  executionScope:       varchar('execution_scope', { length: 16 }).notNull().default('project'),
  // Approval mode (1092): 'autonomous' = a run starts on request; 'required' = a run
  // must first be approved by a human, through the same `approvals` gate that
  // `task.execution` uses. This is the canvas Workflow card's authored setting,
  // which until 1092 was rendered and then dropped on the floor.
  approvalMode:         varchar('approval_mode', { length: 16 }).notNull().default('autonomous'),
  // Fork lineage (0224): a global/shared workflow that gets modified for a project
  // is forked into a custom copy — this points at the template it was forked from.
  parentDefinitionId:   uuid('parent_definition_id').references((): AnyPgColumn => workflowDefinitions.id, { onDelete: 'set null' }),
  createdAt:   timestamp('created_at').notNull().defaultNow(),
  updatedAt:   timestamp('updated_at').notNull().defaultNow(),
  /** Archive (PRD 47 §3.3, migration 1352). NULL = active. */
  archivedAt:  timestamp('archived_at'),
});


// ---------------------------------------------------------------------------
// Workflow variables — the KV store backing the Tools node kinds `set-variable`
// / `get-variable` (scope='run', scopeId=a `workflows.id`) and `increment`
// (scope='definition', scopeId=a `workflow_definitions.id`, so the counter
// persists across runs the way Make's Increment function does). One fact per
// row (3NF): a single generic `scope`/`scopeId` pair rather than two nullable
// FK columns, since a row belongs to exactly one scope kind and the two never
// mix. See application/workflow/cloudExecutor.ts + workflowVariablesRepo.ts.
// ---------------------------------------------------------------------------

export const workflowVariables = pgTable('workflow_variables', {
  id:        uuid('id').primaryKey().defaultRandom(),
  tenantId:  integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  scope:     varchar('scope', { length: 16 }).notNull(),    // 'run' | 'definition'
  scopeId:   varchar('scope_id', { length: 64 }).notNull(), // a workflows.id or workflow_definitions.id
  key:       varchar('key', { length: 255 }).notNull(),
  value:     text('value').notNull().default(''),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (t) => [
  uniqueIndex('uq_workflow_variables_scope_key').on(t.scope, t.scopeId, t.key),
]);


// ---------------------------------------------------------------------------
// Workflow triggers — the materialized, activatable triggers (schedule /
// webhook / rss / inbound-email) extracted from a definition's trigger nodes on
// every save. The scheduler cron reads schedule+rss rows by `nextRunAt`; the
// public webhook + inbound-email entrypoints address rows by `token`. Re-synced
// (delete + recreate) whenever the owning definition is created/updated/imported
// so the registry never drifts from the graph. See application/workflow/triggerSync.
// ---------------------------------------------------------------------------

export const workflowTriggers = pgTable('workflow_triggers', {
  id:            uuid('id').primaryKey().defaultRandom(),
  tenantId:      integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  segmentId:     uuid('segment_id').references(() => segments.id, { onDelete: 'cascade' }),
  definitionId:  uuid('definition_id').notNull().references(() => workflowDefinitions.id, { onDelete: 'cascade' }),
  nodeId:        varchar('node_id', { length: 128 }).notNull(),
  triggerType:   varchar('trigger_type', { length: 32 }).notNull(),  // schedule|webhook|rss|inbound-email|monitor-breach|incident-created|incident-resolved|incident-status-change
  enabled:       boolean('enabled').notNull().default(true),
  config:        text('config').notNull().default('{}'),             // JSON of the trigger node config
  // Run target snapshot, inherited from the definition at sync time.
  runtime:       varchar('runtime', { length: 16 }).notNull().default('host'),
  agentHostId:   integer('agent_host_id').references(() => agentHosts.id, { onDelete: 'set null' }),
  cloudAgentRef: varchar('cloud_agent_ref', { length: 64 }),
  // Addressing (webhook / inbound-email): random URL/address-safe token + optional HMAC secret.
  token:         varchar('token', { length: 64 }).unique(),
  secret:        varchar('secret', { length: 128 }),
  // Polling state (schedule / rss): next due time + dedup cursor for rss.
  nextRunAt:     timestamp('next_run_at'),
  cursor:        text('cursor'),
  lastRunAt:     timestamp('last_run_at'),
  lastStatus:    varchar('last_status', { length: 32 }),
  createdAt:     timestamp('created_at').notNull().defaultNow(),
  updatedAt:     timestamp('updated_at').notNull().defaultNow(),
});


// ---------------------------------------------------------------------------
// Usage snapshots — context window and token telemetry from the agentHost agent
// ---------------------------------------------------------------------------

// LIVES ON THE OPERATIONAL ENDPOINT (transactional-migrations/0013), resolved through
// `runTelemetryDatabase()` — agent-run telemetry is grouped with the usage ledger by
// when it is written. References to core entities are plain ids, not foreign keys.
export const usageSnapshots = pgTable('usage_snapshots', {
  id:               serial('id').primaryKey(),
  tenantId:         integer('tenant_id').notNull(),
  segmentId: uuid('segment_id'),
  // Telemetry belongs to EITHER a self-hosted host OR a cloud agent (0092), so
  // agent_host_id is nullable; cloud rows carry cloud_agent_ref + execution_id instead.
  agentHostId:           integer('agent_host_id'),
  /** Raw-SQL ide_agents.id for cloud-agent runs (no FK; see task.assignedAgentRef). */
  cloudAgentRef:    varchar('cloud_agent_ref', { length: 64 }),
  /** Execution this snapshot belongs to — the trace key for cloud runs (no live session). */
  executionId:      integer('execution_id'),
  sessionKey:       varchar('session_key', { length: 255 }).notNull(),
  inputTokens:      integer('input_tokens').notNull().default(0),
  outputTokens:     integer('output_tokens').notNull().default(0),
  contextTokens:    integer('context_tokens').notNull().default(0),
  contextWindowMax: integer('context_window_max').notNull().default(0),
  compactionCount:  integer('compaction_count').notNull().default(0),
  ts:               timestamp('ts').notNull().defaultNow(),
  createdAt:        timestamp('created_at').notNull().defaultNow(),
});


// ---------------------------------------------------------------------------
// Tool audit events — immutable, append-only log of tool calls made by agents
// ---------------------------------------------------------------------------

// LIVES ON THE OPERATIONAL ENDPOINT (transactional-migrations/0013), resolved through
// `runTelemetryDatabase()` — agent-run telemetry is grouped with the usage ledger by
// when it is written. References to core entities are plain ids, not foreign keys.
export const toolAuditEvents = pgTable('tool_audit_events', {
  id:          serial('id').primaryKey(),
  tenantId:    integer('tenant_id').notNull(),
  segmentId: uuid('segment_id'),
  // Telemetry belongs to EITHER a self-hosted host OR a cloud agent (0092), so
  // agent_host_id is nullable; cloud rows carry cloud_agent_ref + execution_id instead.
  agentHostId:      integer('agent_host_id'),
  /** Raw-SQL ide_agents.id for cloud-agent runs (no FK; see task.assignedAgentRef). */
  cloudAgentRef: varchar('cloud_agent_ref', { length: 64 }),
  /** Execution this event belongs to — the trace key for cloud runs (no live session). */
  executionId: integer('execution_id'),
  runId:       varchar('run_id', { length: 255 }),
  sessionKey:  varchar('session_key', { length: 255 }),
  toolCallId:  varchar('tool_call_id', { length: 255 }),
  toolName:    varchar('tool_name', { length: 255 }).notNull(),
  category:    varchar('category', { length: 100 }),  // free-form classification e.g. thinking, tool, code_edit
  args:        text('args'),     // JSON object stored as text
  result:      text('result'),
  durationMs:  integer('duration_ms'),
  ts:          timestamp('ts').notNull().defaultNow(),
  createdAt:   timestamp('created_at').notNull().defaultNow(),
});

// LIVES ON THE OPERATIONAL ENDPOINT (transactional-migrations/0034), resolved through
// `siblingDatabase(env, db, 'operational')` — run safety telemetry is grouped with the
// per-call trail it mirrors. References to core entities are plain ids, not foreign keys.
//
// PRD 39 §4b write-ahead failover. Before ANY tool runs, a write-ahead-capable host
// appends an intent here with the next per-run `seq`. Only a NON-allowlisted tool waits
// for a server ack of that intent; the server deletes the row on ack, so a row left
// behind is a tool that was about to run (or ran) and never got its ack. The
// stale-execution reaper reads this table to decide whether a stranded host run may be
// re-dispatched: no non-allowlisted intent AND a gap-free sequence ⇒ nothing unsafe was
// attempted ⇒ safe to re-run. A held non-allowlisted intent OR a sequence gap ⇒ the run
// may have repeated a side effect ⇒ fail and ask a human. Old hosts never write here.
export const toolIntents = pgTable('tool_intents', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').notNull(),
  /** The stranded-run trace key — REQUIRED on the wire for write-ahead intents (§4b). */
  executionId: integer('execution_id').notNull(),
  agentHostId: integer('agent_host_id').notNull(),
  /** Monotonic per-run sequence; gap-free when every value 1..max(seq) is present. */
  seq: integer('seq').notNull(),
  /** The tool the host is about to run. `category` is free-form and never used to
   *  classify safety (schema/agents.ts) — only the explicit allowlist decides. */
  toolName: varchar('tool_name', { length: 255 }).notNull(),
  /** True ⇒ this tool is NOT on the re-run allowlist, so it awaited a server ack. */
  requiresAck: boolean('requires_ack').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

/**
 * DAILY ROLLUP of {@link toolAuditEvents} — the compliance record after the raw
 * events age out.
 *
 * WHY IT EXISTS. The raw trail is written per tool CALL, which is the right grain
 * while a run is live and the wrong grain forever: 665k rows / 176 MB, 97% of them
 * a single fortnight of auto-run sweeps, held only because the SOC 2 evidence
 * export reads 90 days back. Folding a day of calls into one row per
 * (tenant, day, tool, category, agent) is a 170:1 compression that keeps every
 * number the compliance lens and the evidence pack actually compute — volume,
 * sensitive-action count, per-tool/per-agent breakdown, duration — because those
 * are all sums over exactly these dimensions. What it drops is the ability to
 * point at ONE call, which past the redaction boundary is already a row with no
 * payload in it.
 *
 * NO FOREIGN KEY ON `agent_host_id`. The raw table cascades its events away when a
 * host row is deleted; an audit record that a deregistered host's activity erases
 * is not an audit record. The rollup deliberately keeps the id as a plain value —
 * the same call `cloud_agent_ref` already makes on the raw table.
 *
 * The grain is UNIQUE (`uq_tool_audit_daily_grain`, declared `NULLS NOT DISTINCT`
 * in SQL — drizzle 0.36 cannot express that qualifier) so a re-fold of a day
 * already folded ADDS to the tally instead of duplicating it.
 */
// LIVES ON THE OPERATIONAL ENDPOINT (transactional-migrations/0013), resolved through
// `runTelemetryDatabase()` — agent-run telemetry is grouped with the usage ledger by
// when it is written. References to core entities are plain ids, not foreign keys.
export const toolAuditDaily = pgTable('tool_audit_daily', {
  id:          serial('id').primaryKey(),
  tenantId:    integer('tenant_id').notNull(),
  /** The UTC calendar day the folded events fall on. Whole days only — a partial
   *  day is never folded, so the boundary can never double-count. */
  day:         date('day').notNull(),
  toolName:    varchar('tool_name', { length: 255 }).notNull(),
  category:    varchar('category', { length: 100 }),
  agentHostId: integer('agent_host_id'),
  cloudAgentRef: varchar('cloud_agent_ref', { length: 64 }),
  /** Tool calls folded into this row. */
  events:      integer('events').notNull(),
  /** Distinct executions WITHIN THE DAY. Summing across days is an upper bound —
   *  a run spanning midnight counts in both. Stated here so readers do not treat
   *  the sum as exact. */
  distinctExecutions: integer('distinct_executions').notNull(),
  durationMsTotal: bigint('duration_ms_total', { mode: 'number' }),
  firstTs:     timestamp('first_ts').notNull(),
  lastTs:      timestamp('last_ts').notNull(),
  createdAt:   timestamp('created_at').notNull().defaultNow(),
}, (t) => ({
  grain: uniqueIndex('uq_tool_audit_daily_grain')
    .on(t.tenantId, t.day, t.toolName, t.category, t.agentHostId, t.cloudAgentRef),
}));

/** An agent assertion whose support is structural rather than inferred from prose. */
// LIVES ON THE OPERATIONAL ENDPOINT (transactional-migrations/0013), resolved through
// `runTelemetryDatabase()` — agent-run telemetry is grouped with the usage ledger by
// when it is written. References to core entities are plain ids, not foreign keys.
export const executionClaims = pgTable('execution_claims', {
  id:          uuid('id').primaryKey().defaultRandom(),
  tenantId:    integer('tenant_id').notNull(),
  executionId: integer('execution_id').notNull(),
  kind:        varchar('kind', { length: 32 }).notNull(),
  statement:   text('statement').notNull(),
  createdAt:   timestamp('created_at').notNull().defaultNow(),
}, (t) => ({
  byExecution: index('idx_execution_claims_execution').on(t.tenantId, t.executionId, t.createdAt),
}));

/** Exact tool-audit rows supporting a claim. Both tables are append-only in SQL. */
export const executionClaimEvidence = pgTable('execution_claim_evidence', {
  claimId:          uuid('claim_id').notNull().references(() => executionClaims.id, { onDelete: 'cascade' }),
  toolAuditEventId: integer('tool_audit_event_id').notNull().references(() => toolAuditEvents.id, { onDelete: 'restrict' }),
  tenantId:         integer('tenant_id').notNull(),
  createdAt:        timestamp('created_at').notNull().defaultNow(),
}, (t) => ({
  pk: primaryKey({ columns: [t.claimId, t.toolAuditEventId] }),
  byEvent: index('idx_execution_claim_evidence_event').on(t.tenantId, t.toolAuditEventId),
}));


// ---------------------------------------------------------------------------
// OTel spans — W3C-compatible workflow trace spans forwarded from BuilderForce Agents
// ---------------------------------------------------------------------------

export const telemetrySpans = pgTable('telemetry_spans', {
  id:               serial('id').primaryKey(),
  tenantId:         integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  segmentId: uuid('segment_id').references(() => segments.id, { onDelete: 'cascade' }),  // DB NOT NULL via trigger (0056); optional in TS so single-mode writes need no change
  agentHostId:           integer('agent_host_id').references(() => agentHosts.id, { onDelete: 'set null' }),
  traceId:          varchar('trace_id', { length: 32 }).notNull(),
  workflowId:       varchar('workflow_id', { length: 36 }),
  taskId:           varchar('task_id', { length: 36 }),
  kind:             varchar('kind', { length: 64 }).notNull(),     // SpanKind from BuilderForce Agents
  agentRole:        varchar('agent_role', { length: 255 }),
  description:      text('description'),
  durationMs:       integer('duration_ms'),
  model:            varchar('model', { length: 255 }),
  inputTokens:      integer('input_tokens'),
  outputTokens:     integer('output_tokens'),
  estimatedCostUsd: integer('estimated_cost_usd_millicents'),       // stored as millicents to avoid floats
  error:            text('error'),
  /** A stage's metrics, flat scalars (1422, docs/specs/own-model.md §4a). NULL = none sent. */
  attributes:       jsonb('attributes').$type<Record<string, number | string | boolean>>(),
  ts:               timestamp('ts').notNull(),
  createdAt:        timestamp('created_at').notNull().defaultNow(),
});


// ---------------------------------------------------------------------------
// Cron jobs (agentHost-scoped, optionally project-associated, synced via GUID)
// ---------------------------------------------------------------------------

export const cronJobs = pgTable('cron_jobs', {
  id:          uuid('id').primaryKey().defaultRandom(),
  tenantId:    integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  segmentId: uuid('segment_id').references(() => segments.id, { onDelete: 'cascade' }),  // DB NOT NULL via trigger (0056); optional in TS so single-mode writes need no change
  agentHostId:      integer('agent_host_id').notNull().references(() => agentHosts.id, { onDelete: 'cascade' }),
  projectId:   bigint('project_id', { mode: 'number' }).references(() => projects.id, { onDelete: 'set null' }),
  /** Scopes the schedule to one assigned agent (`agent_assignments.agent_handle`, migration
   *  1265); NULL = project-wide. The column keeps its name — deployed hosts read
   *  `projectAgentId` off the cron payload. The FK to the handle (ON DELETE CASCADE) was
   *  added by 1269, replacing the one 1265 dropped from `project_agents`. */
  projectAgentId: integer('project_agent_id').references((): AnyPgColumn => agentAssignments.agentHandle, { onDelete: 'cascade' }),
  name:        varchar('name', { length: 255 }).notNull(),
  schedule:    varchar('schedule', { length: 255 }).notNull(),
  taskId:      integer('task_id').references(() => tasks.id, { onDelete: 'set null' }),
  enabled:     boolean('enabled').notNull().default(true),
  lastRunAt:   timestamp('last_run_at'),
  nextRunAt:   timestamp('next_run_at'),
  lastStatus:  varchar('last_status', { length: 50 }),
  createdAt:   timestamp('created_at').notNull().defaultNow(),
  updatedAt:   timestamp('updated_at').notNull().defaultNow(),
});



// ---------------------------------------------------------------------------
// Agent-host messaging channels (migration 0943)
//
// The registry behind `GET /api/agent-hosts/:id/channels`, which answered a
// hardcoded `{ channels: [] }` while a full CRUD surface shipped against it.
//
// NOT a `connector_connections` row: a connection is an ACCOUNT ("our production
// Slack"), a channel is a routing TARGET inside one ("#general") bound to the host
// that runs the adapter. One account carries many targets, so folding them together
// would put a repeating group in a row read on every listing. `connectionId` points
// at the account when the tenant has connected one, which keeps the credential in
// one place instead of pasted per channel.
// ---------------------------------------------------------------------------

export const agentHostChannels = pgTable('agent_host_channels', {
  id:           uuid('id').primaryKey().defaultRandom(),
  tenantId:     integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  segmentId:    uuid('segment_id').references(() => segments.id, { onDelete: 'cascade' }),
  agentHostId:  integer('agent_host_id').notNull().references(() => agentHosts.id, { onDelete: 'cascade' }),
  /** A KIND column, not a table per platform: 'slack' | 'telegram' | 'webhook' | … */
  platform:     varchar('platform', { length: 32 }).notNull(),
  /** The target on that platform — '#general', a chat id, a webhook name. */
  name:         varchar('name', { length: 255 }).notNull(),
  /** The credentialed account this target belongs to; NULL = it carries its own
   *  sealed config below. */
  /** `connector_connections.id`, owned by the integrations domain (§3: an id, not
   *  an imported table). FK declared in migration 0410. */
  connectionId: uuid('connection_id'),
  /** Sealed with the shared per-tenant AES-GCM credential crypto. NEVER a bare
   *  secret, and never returned to a client — the read model exposes only whether
   *  a config is present. */
  configEnc:    text('config_enc'),
  configIv:     varchar('config_iv', { length: 64 }),
  enabled:      boolean('enabled').notNull().default(true),
  /** Reported by the host when it brings the adapter up; NULL until it does. */
  lastStatus:   varchar('last_status', { length: 32 }),
  lastError:    text('last_error'),
  lastSeenAt:   timestamp('last_seen_at'),
  createdAt:    timestamp('created_at').notNull().defaultNow(),
  updatedAt:    timestamp('updated_at').notNull().defaultNow(),
}, (t) => [
  // Re-adding '#general' to the same platform on the same host is the SAME
  // channel, and the database is what says so rather than a check someone
  // remembered to write.
  uniqueIndex('uq_agent_host_channels_target').on(t.agentHostId, t.platform, t.name),
  index('idx_agent_host_channels_tenant').on(t.tenantId, t.agentHostId, t.enabled),
]);

// Cloud agent memory — durable key→fact store backing the shared `memory` capability
// (memory_recall / memory_remember) for Worker/DO agents, scoped per tenant. The
// Worker-safe twin of the on-prem SSM MemoryStore: same tool contract, and since
// migration 1134 the same RETRIEVAL — a pgvector cosine arm fused with the lexical
// arm on the shared 0.7/0.3 formula, rather than an ILIKE standing in for meaning. Unique (tenant_id, key) (migration 0200)
// makes remember() an upsert.
export const agentMemory = pgTable('agent_memory', {
  id:         uuid('id').primaryKey().defaultRandom(),
  tenantId:   integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  key:        varchar('key', { length: 255 }).notNull(),
  content:    text('content').notNull(),
  /** JSON array of tag strings, stored as text. */
  tags:       text('tags').notNull().default('[]'),
  importance: real('importance').notNull().default(0.5),
  // ── Memory governance (0371). Written ONLY through application/memory/memoryService. ──
  /** 'tenant' | 'ticket' | 'agent'. Project-scoped facts live in `projectFacts` (the shared
   *  cross-surface store), so this store holds the workspace-wide and ticket-local
   *  ends of the scope chain. */
  scopeKind:  varchar('scope_kind', { length: 16 }).notNull().default('tenant'),
  /** Concrete owner of the scope: the task id for 'ticket', 0 for 'tenant'. NOT NULL
   *  so `(tenant, scope_kind, scope_id, key)` stays a plain upsert target. */
  scopeId:    integer('scope_id').notNull().default(0),
  /** The owner of an 'agent' scope row (ide_agents.id, from the authenticated run); '' on every shared row (1406).
   *  Part of the upsert target `(tenant, scope_kind, scope_id, agent_ref, key)`. */
  agentRef:   varchar('agent_ref', { length: 64 }).notNull().default(''),
  /** PROVENANCE — where the belief came from: 'agent' | 'cloud-run' | 'ide' | 'brain'
   *  | 'user' | 'ingestion'. */
  origin:     varchar('origin', { length: 64 }).notNull().default('agent'),
  /** The run that formed it, when an agent did (executions.id by value, no FK). */
  originExecutionId: integer('origin_execution_id'),
  /** TTL. NULL = durable. Recall filters expired rows; the retention sweep deletes them. */
  expiresAt:  timestamp('expires_at'),
  /** SEMANTIC RECALL (1134 → 1256 → 1371). The content embedding of the embedder chain's cloud
   *  link, the ONE fingerprint that says what produced it (`emb1|vendor|model|…`, memory's
   *  fingerprint policy), and when it was taken. NULL embedding = not embedded yet: recall answers
   *  from the lexical arm and the backfill sweep fills it. A row whose fingerprint is not the
   *  current embedder's (or is NULL — written before 1371) is STALE: the ANN read skips it and the
   *  sweep re-embeds it in place. */
  embedding1024:            vector('embedding_1024', { dimensions: 1024 }),
  embedding1024Fingerprint: text('embedding_1024_fingerprint'),
  embedded1024At:           timestamp('embedded_1024_at'),
  /** @deprecated The retired 1536-wide paid space — no code reads or writes it; dropped by the held
   *  contract migration 1372 (expand/contract push 2, after 1371's backfill has drained). */
  embedding:      vector('embedding', { dimensions: 1536 }),
  /** @deprecated Per-row model stamp, replaced by `embedding1024Fingerprint`; dropped by 1372. */
  embeddingModel: varchar('embedding_model', { length: 64 }),
  /** @deprecated Dropped by 1372. */
  embeddedAt:     timestamp('embedded_at'),
  /** @deprecated Per-row model stamp of `embedding1024`, replaced by `embedding1024Fingerprint`; dropped by 1372. */
  embedding1024Model: varchar('embedding_1024_model', { length: 64 }),
  createdAt:  timestamp('created_at').notNull().defaultNow(),
  updatedAt:  timestamp('updated_at').notNull().defaultNow(),
}, (t) => ({
  /** The memory upsert target (1406): a database built from this schema must carry it, or every remember fails its ON CONFLICT. */
  scopeAgentKey: uniqueIndex('agent_memory_scope_agent_key_uq').on(t.tenantId, t.scopeKind, t.scopeId, t.agentRef, t.key),
}));


export const qaRuns = pgTable('qa_runs', {
  id:            uuid('id').primaryKey().defaultRandom(),
  tenantId:      integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  segmentId:     uuid('segment_id').references(() => segments.id, { onDelete: 'cascade' }),
  projectId:     bigint('project_id', { mode: 'number' }).references(() => projects.id, { onDelete: 'cascade' }),
  testId:        uuid('test_id').references(() => qaTests.id, { onDelete: 'set null' }),
  // Which persona + target this run executed against (for role-aware result triage).
  credentialId:  uuid('credential_id').references(() => qaCredentials.id, { onDelete: 'set null' }),
  targetId:      uuid('target_id').references(() => qaTargets.id, { onDelete: 'set null' }),
  // Correlates all runs from one CI invocation (the GitHub run id).
  runKey:        varchar('run_key', { length: 64 }),
  trigger:       varchar('trigger', { length: 16 }).notNull().default('ci'),   // 'ci' | 'manual' | 'cron'
  // 'queued' | 'running' | 'passed' | 'failed' | 'error' | 'skipped'
  status:        varchar('status', { length: 16 }).notNull().default('queued'),
  browser:       varchar('browser', { length: 32 }),
  targetUrl:     varchar('target_url', { length: 512 }),
  commitSha:     varchar('commit_sha', { length: 64 }),
  durationMs:    integer('duration_ms'),
  totalSteps:    integer('total_steps'),
  passedSteps:   integer('passed_steps'),
  errorMessage:  text('error_message'),
  screenshotKeys: text('screenshot_keys'),  // JSON array of artifact paths/URLs
  logs:          text('logs'),
  startedAt:     timestamp('started_at'),
  finishedAt:    timestamp('finished_at'),
  createdAt:     timestamp('created_at').notNull().defaultNow(),
});


export const qaRunSteps = pgTable('qa_run_steps', {
  id:           serial('id').primaryKey(),
  runId:        uuid('run_id').notNull().references(() => qaRuns.id, { onDelete: 'cascade' }),
  seq:          integer('seq').notNull().default(0),
  action:       varchar('action', { length: 32 }).notNull(),
  selector:     text('selector'),
  status:       varchar('status', { length: 16 }).notNull(),   // 'passed' | 'failed' | 'skipped'
  durationMs:   integer('duration_ms'),
  errorMessage: text('error_message'),
  screenshotKey: varchar('screenshot_key', { length: 512 }),
  createdAt:    timestamp('created_at').notNull().defaultNow(),
});


/** Per-ticket lifecycle state machine sitting ABOVE the workflow engine. */
export const ticketRuns = pgTable('ticket_runs', {
  id:                uuid('id').primaryKey().defaultRandom(),
  tenantId:          integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  segmentId:         uuid('segment_id').references(() => segments.id, { onDelete: 'cascade' }),
  boardId:           uuid('board_id').notNull().references(() => boards.id, { onDelete: 'cascade' }),
  taskId:            integer('task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  currentSwimlaneId: uuid('current_swimlane_id').references(() => swimlanes.id, { onDelete: 'set null' }),
  // queued|awaiting_gate|stage_running|stage_completed|advancing|needs_attention|done|cancelled
  lifecycle:         varchar('lifecycle', { length: 24 }).notNull().default('queued'),
  currentWorkflowId: uuid('current_workflow_id').references(() => workflows.id, { onDelete: 'set null' }),
  // The spawned run_workflow workflow this ticket is parked on (lifecycle
  // 'awaiting_workflow'); resumed when that workflow settles (migration 0171).
  awaitingWorkflowId: uuid('awaiting_workflow_id').references(() => workflows.id, { onDelete: 'set null' }),
  stageHistory:      text('stage_history'),   // JSON array of {swimlaneId, workflowId, status, at}
  branchName:        varchar('branch_name', { length: 255 }),
  error:             text('error'),
  createdAt:         timestamp('created_at').notNull().defaultNow(),
  updatedAt:         timestamp('updated_at').notNull().defaultNow(),
  // UNIQUE (board_id, task_id) enforced in migration 0064.
});


// ---------------------------------------------------------------------------
// Migration staging (migration 0256) — "stage before it lands" import buffer.
// One import_run = one wizard session; nothing touches projects/tasks/members
// until commit. See application/migration/MigrationService.
// ---------------------------------------------------------------------------

export const importRuns = pgTable('import_runs', {
  id:           uuid('id').primaryKey().defaultRandom(),
  tenantId:     integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  segmentId:    uuid('segment_id').references(() => segments.id, { onDelete: 'cascade' }),
  provider:     varchar('provider', { length: 24 }).notNull(),
  credentialId: uuid('credential_id').references(() => integrationCredentials.id, { onDelete: 'set null' }),
  /** 'migrate' (one-time) | 'sync' (ongoing only) | 'both'. */
  mode:         varchar('mode', { length: 12 }).notNull().default('migrate'),
  /** discovering | staged | mapped | importing | completed | failed | cancelled. */
  status:       varchar('status', { length: 16 }).notNull().default('discovering'),
  summary:      jsonb('summary'),
  errorMessage: text('error_message'),
  createdBy:    varchar('created_by', { length: 36 }),
  createdAt:    timestamp('created_at').notNull().defaultNow(),
  updatedAt:    timestamp('updated_at').notNull().defaultNow(),
});


// ---------------------------------------------------------------------------
// Learned Model Routing (PRD 13 / migration 0198) — the OUTCOME fact table.
// One row per TERMINAL cloud run, joining its (action_type, resolved_model) to a
// composite 0..1 outcome score. The durable source of truth analytics + the
// derived `routing:v2:<scope>` KV blob read from. Idempotent on execution_id.
// ---------------------------------------------------------------------------
// LIVES ON THE OPERATIONAL ENDPOINT (transactional-migrations/0013), resolved through
// `runTelemetryDatabase()` — agent-run telemetry is grouped with the usage ledger by
// when it is written. References to core entities are plain ids, not foreign keys.
export const runModelOutcomes = pgTable('run_model_outcomes', {
  id:               serial('id').primaryKey(),
  tenantId:         integer('tenant_id'),
  projectId:        bigint('project_id', { mode: 'number' }),
  /** Dangles after the task is deleted (it used to be SET NULL); readers match it
   *  against core by id and treat a missing task as none. */
  taskId:           integer('task_id'),
  /** The terminal cloud run this outcome scores. Unique (the scorer upserts on it
   *  so it is idempotent across the multiple terminal paths). No FK — executions is
   *  pruned independently and a scored outcome should survive the run row. The
   *  `.unique()` backs the scorer's `onConflictDoNothing({ target: executionId })`
   *  (migration 0197 creates `run_model_outcomes_execution_id_key`). NULLABLE since
   *  migration 0283: client/IDE/on-prem runs have no cloud execution and instead
   *  key on `clientRunId`. */
  executionId:      integer('execution_id').unique(),
  /** Where the outcome came from: 'cloud' (default) | 'onprem' | 'ide' | 'external' | 'canvas'
   *  (migration 0283; no CHECK, so 'canvas' needed no migration). Lets analytics split learned-routing quality by surface. */
  source:           varchar('source', { length: 16 }).notNull().default('cloud'),
  /** The client's own idempotency key for a NON-cloud run (no execution id).
   *  Partial-unique so client runs upsert on it while cloud rows (NULL) don't
   *  collide (migration 0283). */
  clientRunId:      varchar('client_run_id', { length: 128 }),
  cloudAgentRef:    varchar('cloud_agent_ref', { length: 64 }),
  /** The cached task action-type label at scoring time (defaults to 'other'). */
  actionType:       varchar('action_type', { length: 32 }).notNull().default('other'),
  /** The model ROLE this run scored (`ModelRole`), or NULL when unknown (migration 1169).
   *  Cloud runs are 'code'; a client run reports its own. Feeds the blob's `byRole`. */
  role:             varchar('role', { length: 16 }),
  /** The model the run actually locked onto (most-frequent llm_usage_log.model). */
  resolvedModel:    varchar('resolved_model', { length: 200 }).notNull(),
  /** effectivePlan at run time (free | pro | teams). */
  plan:             varchar('plan', { length: 16 }).notNull(),
  /** Composite 0..1 outcome score (see computeOutcomeScore / PRD D3). */
  score:            real('score').notNull(),
  merged:           boolean('merged').notNull().default(false),
  ciGreen:          boolean('ci_green').notNull().default(false),
  /** A coding_model_degraded event fired during the run (floored onto a non-coder). */
  degraded:         boolean('degraded').notNull().default(false),
  steps:            integer('steps').notNull().default(0),
  /** Millicents the run cost. NULL = the run reported none: UNKNOWN, not free (migration 1284 / 0027).
   *  Sums and averages skip NULLs; never read one as 0. */
  costUsdMillicents: integer('cost_usd_millicents'),
  terminalStatus:   varchar('terminal_status', { length: 16 }).notNull(), // completed|failed|cancelled
  /** The run died on a PROVIDER RATE LIMIT (migration 0485) — `classifyRunFailure`
   *  returned `rate_limited`. An AVAILABILITY fact, never a quality one: the learned
   *  router demotes a chronically-429ing model without letting the 0.0 score that a
   *  failed run necessarily carries teach it that the model writes bad code. */
  rateLimited:      boolean('rate_limited').notNull().default(false),
  // ── Literal tool-use + human-review telemetry (migration 0333) ─────────────
  // Captured by the scorer from tool_audit_events / approvals / the PR row so trait
  // reinforcement reads REAL counts (toolErrorRate = tool_errors/tool_calls;
  // humanRejected = an approval rejected OR the PR closed unmerged) instead of the old
  // degraded/cancelled PROXIES. NULLABLE on purpose: rows scored BEFORE 0333 stay NULL
  // and `outcomeToSignal` falls back to the historical proxy for those alone.
  /** Total tool calls the run made (category='tool' audit events). */
  toolCalls:        integer('tool_calls'),
  /** How many of those tool calls returned an error (`ok:false`). */
  toolErrors:       integer('tool_errors'),
  /** A human rejected the work: a bubbled-up approval was rejected OR the PR was
   *  closed without merging. */
  humanRejected:    boolean('human_rejected'),
  // ── Semantic evaluation (Layer 6 — eval, migration 0222) ──────────────────
  // Quality scores for the run's deliverable, 0..1. Nullable: populated by the
  // evaluator on terminal (lexical, inline, zero-cost) or upgraded by the
  // LLM-as-judge /api/eval surface. evalMethod records which backend produced them.
  /** Answer grounded in its context (1 = fully grounded). */
  faithfulness:     real('faithfulness'),
  /** Deliverable addresses the task asked (1 = fully on-topic). */
  answerRelevance:  real('answer_relevance'),
  /** Share of the answer NOT grounded in context (0 = none). */
  hallucinationRate: real('hallucination_rate'),
  /** 'lexical' | 'llm' — which evaluation backend scored this run. */
  evalMethod:       varchar('eval_method', { length: 8 }),
  // ── PRD 35 §8.2 uniform outcome row (transactional 0025 + 0026; core 1282) ─
  // One row per run, every entry point. The telemetry label the adapter stamped
  // (§5 rule 3: never branched on for behaviour); the efficiency counters the run
  // state carried; `verify` the declared verify phase's coarse result. Nullable /
  // defaulted so rows scored before the migration stay valid.
  /** Which entry point ran the run: vscode | web | rovr | canvas | on-prem | cloud. */
  entryPoint:       varchar('entry_point', { length: 16 }),
  /** How many times the transcript was compacted this run. */
  compactions:      integer('compactions').notNull().default(0),
  /** How many stall recoveries the run's model policy performed. */
  stallRecoveries:  integer('stall_recoveries').notNull().default(0),
  /** How many times the run escalated (forced-progress / stronger-model step). */
  escalations:      integer('escalations').notNull().default(0),
  /** The declared verify phase's result: passed | failed | not-run. */
  verify:           varchar('verify', { length: 8 }).notNull().default('not-run'),
  /** The turn the first spawn happened on; NULL when nothing was spawned. */
  firstSpawnTurn:   integer('first_spawn_turn'),
  /** Covered reads answered from coverage (a stub or a replay), never dispatched. */
  coveredReadStubs: integer('covered_read_stubs'),
  /** `cat`/`sed`/`head`/`tail` of a workspace file through the shell. */
  shellFileReads:   integer('shell_file_reads'),
  /** Calls that errored with "not a repo". */
  repoErrors:       integer('repo_errors'),
  /** Tokens the context pack contributed. */
  contextPackTokens: integer('context_pack_tokens'),
  /** The model preflight result: ok | refreshed | degraded:<reason>. */
  modelPreflight:   varchar('model_preflight', { length: 32 }),
  /** Turns that claimed readiness then only read (WS8p `unkept_ready`). */
  unkeptReadyClaims: integer('unkept_ready_claims'),
  /** The A3 progress trips, by signal ({ signal: count } as JSONB). */
  progressTrips:    jsonb('progress_trips'),
  /** A sub-agent's row: the `client_run_id` of the owner's row (migrations 1285 / 0028); NULL for an owner. */
  parentRunId:      varchar('parent_run_id', { length: 128 }),
  /** The run's own bounded span trace + counts (learned-routing `RunOutcomeTrace`, migrations 1427 / 0041); NULL = not measured. */
  trace:            jsonb('trace'),
  /** The efficiency report the run's settle computed over its trace (run-delta `EfficiencyReport`, migrations 1427 / 0041). */
  efficiency:       jsonb('efficiency'),
  /** Input + output tokens across the run's turns, as the run counted them. */
  tokens:           integer('tokens'),
  /** Prompt-cache reads across the run's turns. */
  cacheReadTokens:  integer('cache_read_tokens'),
  /** TRUE = this row is CODING-RUN EVIDENCE (migration 1284 / transactional 0027). FALSE for a run
   *  that is not (a Creation Canvas turn): recorded for the uniform telemetry row only — never
   *  folded into the routing blob or re-admitted by a rebuild, and excluded from every lens that
   *  ranks models or measures coding effectiveness (see application/shared/codingEvidence). */
  routingSignal:    boolean('routing_signal').notNull().default(true),
  /** TRUE = the run failed because the TENANT ran out of quota/budget (migration 1284 / transactional 0027):
   *  stored, but not evidence about the model, so the routing table never learns from it
   *  (`application/shared/codingEvidence` `teachesRouting`). A separate fact from `routingSignal`. */
  quotaExhausted:   boolean('quota_exhausted').notNull().default(false),
  createdAt:        timestamp('created_at').notNull().defaultNow(),
}, (t) => [
  // Declared with its predicate so an upsert on `clientRunId` is held to restating it
  // (`check:conflict-targets`) — the index exists since 0283 either way.
  uniqueIndex('run_model_outcomes_client_run_id_key').on(t.clientRunId).where(sql`client_run_id IS NOT NULL`),
]);


// ---------------------------------------------------------------------------
// Verifier-cascade outcomes (migration 1254) — the D2 difficulty router's training
// rows: one per weak-model attempt the D1 cascade's verifier judged. `features` is the
// raw `DifficultyFeatures` (@builderforce/difficulty-router), so a scaling change
// re-featurizes old rows. Plain ids, no FKs (run telemetry, like `run_model_outcomes`).
// Writer: `recordCascadeOutcome`; reader: the daily training sweep — never the hot path.
// ---------------------------------------------------------------------------
export const cascadeOutcomes = pgTable('cascade_outcomes', {
  id:          bigserial('id', { mode: 'number' }).primaryKey(),
  tenantId:    integer('tenant_id').notNull(),
  executionId: varchar('execution_id', { length: 128 }).notNull(),
  actionType:  varchar('action_type', { length: 32 }).notNull(),
  role:        varchar('role', { length: 16 }).notNull(),
  weakModel:   varchar('weak_model', { length: 200 }).notNull(),
  passed:      boolean('passed').notNull(),
  verifier:    varchar('verifier', { length: 64 }).notNull(),
  features:    jsonb('features').notNull(),
  createdAt:   timestamp('created_at').notNull().defaultNow(),
}, (t) => [
  index('cascade_outcomes_tenant_created_idx').on(t.tenantId, t.createdAt),
]);

// ---------------------------------------------------------------------------
// Human ratings of model output (migration 0468).
//
// The SIBLING fact to `run_model_outcomes`: that table learns which model ships
// working code from merges and CI; this one learns which model produces work a
// person actually accepted, from the thumbs they pressed. Chat and canvas turns
// have no run, no PR and no CI, so before this they taught the router nothing —
// while the thumbs sat unqueryable inside `brain_chat_messages.metadata`.
//
// Grain: ONE row per rater per rated thing (the unique index below). Clearing a
// vote deletes the row — "no opinion" is an absent fact, not a third value.
// ---------------------------------------------------------------------------
export const llmActionRatings = pgTable('llm_action_ratings', {
  id:               serial('id').primaryKey(),
  tenantId:         integer('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }),
  /** Who pressed it — part of the uniqueness key, so two members of a shared chat
   *  keep their own votes instead of overwriting each other. */
  userId:           varchar('user_id', { length: 64 }).notNull(),
  projectId:        bigint('project_id', { mode: 'number' }).references(() => projects.id, { onDelete: 'set null' }),
  /** 'brain' | 'canvas' | 'vscode' | 'execution' — where the press happened. */
  surface:          varchar('surface', { length: 16 }).notNull().default('brain'),
  /** 'turn' (an assistant reply) | 'tool' (one tool execution). */
  subjectKind:      varchar('subject_kind', { length: 16 }).notNull().default('turn'),
  /** The rated thing's id in ITS OWN surface. Deliberately opaque — a foreign key
   *  would have to point at four different tables. */
  subjectRef:       varchar('subject_ref', { length: 128 }).notNull(),
  /** The closed action taxonomy the learned router already ranks on, so a rating
   *  lands in the same bucket a cloud run does and the two are comparable. */
  actionType:       varchar('action_type', { length: 32 }).notNull().default('other'),
  /** WHICH MCP tool the rated turn executed, when it executed one. Null for a
   *  prose-only reply — "it answered badly" is a real, rateable outcome. */
  toolName:         varchar('tool_name', { length: 120 }),
  /** The model that actually served it (the gateway's resolved id). We always know
   *  this, even when the user was shown only "Builderforce Free". */
  resolvedModel:    varchar('resolved_model', { length: 200 }).notNull(),
  plan:             varchar('plan', { length: 16 }).notNull().default('free'),
  /** +1 up, -1 down (CHECK-constrained in the migration). */
  rating:           smallint('rating').notNull(),
  comment:          text('comment'),
  createdAt:        timestamp('created_at').notNull().defaultNow(),
  updatedAt:        timestamp('updated_at').notNull().defaultNow(),
});


// ---------------------------------------------------------------------------
// Digital Transformation / Architect repo-analysis tool (migration 0072).
// Cloud-only LLM analysis of a project's mapped repos, driven by
// AnalysisRunnerDO one stage per alarm() tick. See repoAnalysisRoutes +
// ArchitectAnalysisService + the RepoSource provider clients.
// ---------------------------------------------------------------------------

/** One analysis invocation — the job + state-machine mirror the UI polls. */
export const repoAnalysisRuns = pgTable('repo_analysis_runs', {
  id:             uuid('id').primaryKey().defaultRandom(),
  tenantId:       integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  segmentId:      uuid('segment_id').references(() => segments.id, { onDelete: 'cascade' }),
  projectId:      bigint('project_id', { mode: 'number' }).notNull().references(() => projects.id, { onDelete: 'cascade' }),
  // queued | fetching | analyzing | writing_back | completed | partial | failed
  status:         varchar('status', { length: 24 }).notNull().default('queued'),
  stage:          varchar('stage', { length: 40 }),
  progress:       integer('progress').notNull().default(0),
  // brownfield | greenfield | parallel (headline from the recommendation artifact)
  recommendation: varchar('recommendation', { length: 24 }),
  effectivePlan:  varchar('effective_plan', { length: 8 }),
  tokenBudget:    integer('token_budget'),
  tokensUsed:     integer('tokens_used').notNull().default(0),
  error:          text('error'),
  triggeredBy:    varchar('triggered_by', { length: 36 }),
  startedAt:      timestamp('started_at'),
  finishedAt:     timestamp('finished_at'),
  createdAt:      timestamp('created_at').notNull().defaultNow(),
  updatedAt:      timestamp('updated_at').notNull().defaultNow(),
});


/** One generated output per run (6 kinds). Unique (run_id, kind) → upsert on retry. */
export const repoAnalysisArtifacts = pgTable('repo_analysis_artifacts', {
  id:        uuid('id').primaryKey().defaultRandom(),
  tenantId:  integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  segmentId: uuid('segment_id').references(() => segments.id, { onDelete: 'cascade' }),
  runId:     uuid('run_id').notNull().references(() => repoAnalysisRuns.id, { onDelete: 'cascade' }),
  projectId: bigint('project_id', { mode: 'number' }).notNull().references(() => projects.id, { onDelete: 'cascade' }),
  // diagnostic | business | arch_4plus1 | antipatterns | principles | recommendation
  kind:      varchar('kind', { length: 32 }).notNull(),
  title:     varchar('title', { length: 255 }),
  bodyMd:    text('body_md'),       // human Markdown (Mermaid in fences)
  dataJson:  text('data_json'),     // structured strict-schema output (agent-consumable)
  model:     varchar('model', { length: 255 }),
  tokens:    integer('tokens'),
  status:    varchar('status', { length: 16 }).notNull().default('complete'),  // complete | skipped | failed
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
  // Unique (run_id, kind) enforced by migration 0072.
});


// ── Slice 5: Runtime-agnostic agent dispatch (agentHost OR cloud OR browser) ──────

/**
 * One unit of agent execution for a swimlane stage. A "stage" is the set of
 * dispatches sharing (ticket_run_id, swimlane_id, stage_seq). Each carries the
 * registered agent + its model (the user's own LLM), the runtime tier, and a
 * status the executor (a agentHost push, or a browser PULL worker) drives to a
 * terminal state. When all dispatches in a stage are terminal the coordinator
 * advances the ticket (autonomous mode) or routes it to needs-attention.
 */
export const agentDispatches = pgTable('agent_dispatches', {
  id:           uuid('id').primaryKey().defaultRandom(),
  tenantId:     integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  segmentId:    uuid('segment_id').references(() => segments.id, { onDelete: 'cascade' }),
  ticketRunId:  uuid('ticket_run_id').notNull().references(() => ticketRuns.id, { onDelete: 'cascade' }),
  swimlaneId:   uuid('swimlane_id').references(() => swimlanes.id, { onDelete: 'set null' }),
  /** The lane-staffing row this dispatch ran as. Re-pointed to the canonical
   *  `agent_assignments` by migration 1085, which carried the old ids over precisely so
   *  this link survives — it is the only record of WHICH configured agent a stage ran. */
  assignmentId: uuid('assignment_id').references((): AnyPgColumn => agentAssignments.id, { onDelete: 'set null' }),
  taskId:       integer('task_id').references(() => tasks.id, { onDelete: 'set null' }),
  /** @deprecated Legacy numeric agent ref; the FK was dropped in 1347. Use
   *  `agentRegistrationId`, the canonical link (backfilled in 0394). */
  agentId:      integer('agent_id'),
  agentRegistrationId: uuid('agent_registration_id').references(() => agentRegistrations.id, { onDelete: 'set null' }),
  agentDefinitionVersionId: uuid('agent_definition_version_id').references(() => agentDefinitionVersions.id, { onDelete: 'restrict' }),
  /** Monotonic per-ticket stage counter so a retried lane is a distinct stage. */
  stageSeq:     integer('stage_seq').notNull().default(0),
  role:         varchar('role', { length: 120 }).notNull(),
  runtime:      varchar('runtime', { length: 16 }).notNull().default('cloud'),  // local|cloud|remote|browser
  target:       varchar('target', { length: 120 }),
  /** The LLM the agent runs (the user's own model), as a gateway id (`<vendor>/<model>`). */
  model:        varchar('model', { length: 160 }),
  input:        text('input'),
  // pending|claimed|running|completed|failed|cancelled
  status:       varchar('status', { length: 16 }).notNull().default('pending'),
  output:       text('output'),
  error:        text('error'),
  dependsOn:    text('depends_on'),     // JSON array of sibling dispatch ids
  /** AgentHost correlation id, or the browser worker's claim token. */
  externalRef:  varchar('external_ref', { length: 128 }),
  position:     integer('position').notNull().default(0),
  claimedAt:    timestamp('claimed_at'),
  completedAt:  timestamp('completed_at'),
  createdAt:    timestamp('created_at').notNull().defaultNow(),
  updatedAt:    timestamp('updated_at').notNull().defaultNow(),
});


/**
 * Diagnostics & Tools — saved runs of a free tool (calculator/questionnaire).
 * Definitions are code (application/tools); this stores kept results. See
 * migration 0217.
 */
export const toolRuns = pgTable('tool_runs', {
  id:         uuid('id').primaryKey().defaultRandom(),
  tenantId:   integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  segmentId:  uuid('segment_id').references(() => segments.id, { onDelete: 'cascade' }),
  // When set, the run was scored AGAINST this project; it contributes to the
  // project's diagnostic rating (which rolls up to the tenant). Null = workspace.
  projectId:  bigint('project_id', { mode: 'number' }).references(() => projects.id, { onDelete: 'cascade' }),
  // When set, the diagnostic was scored against a single ticket (migration 0275) —
  // the ticket audit engine checks kind='diagnostic' requirements by looking for a
  // tool_run on the task. Null = project/workspace-scoped run.
  taskId:     integer('task_id').references(() => tasks.id, { onDelete: 'set null' }),
  toolId:     varchar('tool_id', { length: 64 }).notNull(),
  kind:       varchar('kind', { length: 16 }).notNull().default('self'), // self | data
  input:      jsonb('input').notNull().default(sql`'{}'::jsonb`),
  result:     jsonb('result').notNull().default(sql`'{}'::jsonb`),
  createdBy:  varchar('created_by', { length: 36 }),
  createdAt:  timestamp('created_at').notNull().defaultNow(),
}, (t) => ({
  byTenantTool: index('idx_tool_runs_tenant_tool').on(t.tenantId, t.toolId, t.createdAt),
  byProject: index('idx_tool_runs_project').on(t.tenantId, t.projectId, t.toolId, t.createdAt),
}));


/**
 * Latest anonymous tool result per (visitor, tool) (migration 0279) — upserted on
 * every free run so a returning visitor can see their diagnostics again and we can
 * target them with a sign-up. Bounded (one row per visitor+tool) via upsert.
 */
export const marketingToolRuns = pgTable('marketing_tool_runs', {
  id:         uuid('id').primaryKey().defaultRandom(),
  visitorId:  varchar('visitor_id', { length: 64 }).notNull(),
  toolId:     varchar('tool_id', { length: 64 }).notNull(),
  input:      jsonb('input').notNull().default(sql`'{}'::jsonb`),
  result:     jsonb('result').notNull().default(sql`'{}'::jsonb`),
  createdAt:  timestamp('created_at').notNull().defaultNow(),
  updatedAt:  timestamp('updated_at').notNull().defaultNow(),
}, (t) => ({
  byVisitorTool: uniqueIndex('uq_marketing_tool_runs').on(t.visitorId, t.toolId),
  byVisitor: index('idx_marketing_tool_runs_visitor').on(t.visitorId, t.updatedAt),
}));


// ---------------------------------------------------------------------------
// Execution rollback (0350) — the undo log for autonomous runs
// ---------------------------------------------------------------------------

/**
 * Audit + undo log for a cloud run's REPOSITORY artifacts. One row per run that
 * committed to a ticket branch. Modelled on {@link contributorMerges} (0205): the
 * `undoPayload` snapshots enough state (the paths written, the commit shas, the
 * branch/base, the PR) for a later revert to prove nothing moved underneath it,
 * `status` flips exactly once, and `revertedAt` stamps the flip.
 *
 * `executionId` is ON DELETE SET NULL on purpose — the record of what a run did to
 * a repo must outlive the run row, and a null id is precisely the "a participant
 * was hard-deleted" condition the revert refuses on.
 */
export const executionRollbacks = pgTable('execution_rollbacks', {
  id:               uuid('id').primaryKey().defaultRandom(),
  tenantId:         integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  segmentId:        uuid('segment_id').references(() => segments.id, { onDelete: 'cascade' }),
  projectId:        bigint('project_id', { mode: 'number' }).references(() => projects.id, { onDelete: 'set null' }),
  taskId:           integer('task_id').references(() => tasks.id, { onDelete: 'set null' }),
  executionId:      integer('execution_id').references(() => executions.id, { onDelete: 'set null' }),
  repoId:           uuid('repo_id').references(() => projectRepositories.id, { onDelete: 'set null' }),
  provider:         varchar('provider', { length: 16 }),
  branchName:       varchar('branch_name', { length: 255 }),
  baseBranch:       varchar('base_branch', { length: 255 }),
  prRowId:          uuid('pr_row_id').references(() => pullRequests.id, { onDelete: 'set null' }),
  undoPayload:      jsonb('undo_payload'),
  /** 'active' | 'reverted' | 'torn_down' | 'refused' | 'revert_pr' (a revert pull
   *  request is open against the base — the undo is proposed, not yet applied) */
  status:           varchar('status', { length: 16 }).notNull().default('active'),
  refusalCode:      varchar('refusal_code', { length: 32 }),
  refusalReason:    text('refusal_reason'),
  revertedByUserId: varchar('reverted_by_user_id', { length: 36 }),
  createdAt:        timestamp('created_at').notNull().defaultNow(),
  revertedAt:       timestamp('reverted_at'),
}, (t) => [
  index('idx_execution_rollbacks_execution').on(t.executionId),
  index('idx_execution_rollbacks_tenant_status').on(t.tenantId, t.status),
  index('idx_execution_rollbacks_task').on(t.taskId),
]);


// ---------------------------------------------------------------------------
// Tables that existed in migrations but had no Drizzle definition until now.
// Their absence is why the routes/services below them dropped to raw SQL; with
// these defined, the Drizzle query builder is the ONE access path (no raw neon).
// ---------------------------------------------------------------------------

/** Per-call inference telemetry for a trained IDE agent (0036). */
export const agentInferenceLogs = pgTable('agent_inference_logs', {
  id:               text('id').primaryKey(),
  agentId:          text('agent_id').notNull().references(() => ideAgents.id, { onDelete: 'cascade' }),
  modelRef:         text('model_ref').notNull(),
  promptTokens:     integer('prompt_tokens'),
  completionTokens: integer('completion_tokens'),
  latencyMs:        integer('latency_ms'),
  status:           text('status').notNull(),
  errorMessage:     text('error_message'),
  inferenceMode:    text('inference_mode'),
  createdAt:        timestamp('created_at').notNull().defaultNow(),
});


/** Retrieval chunks backing an agent's recalled knowledge (0249). */
export const agentKnowledgeChunks = pgTable('agent_knowledge_chunks', {
  id:        text('id').primaryKey(),
  tenantId:  integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  agentId:   text('agent_id').notNull().references(() => ideAgents.id, { onDelete: 'cascade' }),
  ordinal:   integer('ordinal').notNull(),
  chunkText: text('chunk_text').notNull(),
  source:    text('source'),
  origin:    varchar('origin', { length: 64 }).notNull().default('ingestion'),
  expiresAt: timestamp('expires_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (t) => ({ byTenantAgent: index('idx_agent_knowledge_chunks_tenant_agent').on(t.tenantId, t.agentId, t.ordinal) }));


// ---------------------------------------------------------------------------
// Multi-agent coordination (migration 0370)
//
// A swimlane stage can dispatch SEVERAL agents at once — dispatches with no
// `dependsOn` all become ready together, and the 'any'/'n_of_m' success policies
// exist for exactly that. Those agents share one git branch. These two tables are
// the arbiter that was missing: a lease is mutual exclusion over a named resource,
// and a note is how concurrent agents tell each other what they are doing.
//
// Everything here is written through application/coordination — never inline.
// ---------------------------------------------------------------------------

/**
 * A mutual-exclusion lease over one canonical resource (see
 * domain/coordination/resourceKey.ts). The DB-level guarantee is a PARTIAL UNIQUE
 * INDEX on `(tenant_id, resource_key) WHERE released_at IS NULL`, which makes
 * `INSERT … ON CONFLICT DO NOTHING` an atomic test-and-set — the only concurrency
 * primitive available on neon-http, which has no interactive transactions.
 *
 * `expiresAt` keeps the lock crash-safe: a dead run's lease is stealable once past
 * its expiry, so a path can never be wedged forever by a run that never released.
 */
export const resourceLeases = pgTable('resource_leases', {
  id:           uuid('id').primaryKey().defaultRandom(),
  tenantId:     integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  /** Canonical key, e.g. `repo:acme/web:src/app.ts`. Never a raw model string. */
  resourceKey:  varchar('resource_key', { length: 512 }).notNull(),
  /** 'exclusive' (one holder) | 'shared' (many readers; blocks an exclusive claim). */
  mode:         varchar('mode', { length: 16 }).notNull().default('exclusive'),
  /** The coordination scope this lease is visible in — `ticket:<taskId>`. */
  scopeKey:     varchar('scope_key', { length: 255 }).notNull(),
  /** Holding run (executions.id by value, no FK — rehearsals hold leases too). */
  executionId:  integer('execution_id'),
  holderLabel:  varchar('holder_label', { length: 255 }).notNull(),
  taskId:       integer('task_id').references(() => tasks.id, { onDelete: 'cascade' }),
  reason:       text('reason'),
  acquiredAt:   timestamp('acquired_at').notNull().defaultNow(),
  expiresAt:    timestamp('expires_at').notNull(),
  releasedAt:   timestamp('released_at'),
});


/**
 * The shared workspace ("blackboard") for one coordination scope. Run-scoped WORKING
 * state — intent, hand-offs, decisions a peer must not contradict. Deliberately NOT
 * memory: memory is durable cross-ticket knowledge with scope/TTL/provenance rules
 * (0371); a note dies with its ticket. One row per (scope, key): posting the same key
 * overwrites, because the board holds CURRENT intent and `tool_audit_events` already
 * keeps the history.
 */
export const coordinationNotes = pgTable('coordination_notes', {
  id:                uuid('id').primaryKey().defaultRandom(),
  tenantId:          integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  scopeKey:          varchar('scope_key', { length: 255 }).notNull(),
  taskId:            integer('task_id').references(() => tasks.id, { onDelete: 'cascade' }),
  key:               varchar('key', { length: 255 }).notNull(),
  content:           text('content').notNull(),
  authorExecutionId: integer('author_execution_id'),
  authorLabel:       varchar('author_label', { length: 255 }).notNull(),
  createdAt:         timestamp('created_at').notNull().defaultNow(),
  updatedAt:         timestamp('updated_at').notNull().defaultNow(),
});

// ═══ from llm.ts ═══
/**
 * Schema — llm context.
 *
 * Split out of the single 7,500-line `schema.ts`, which held all 322 tables
 * in one file and was the largest source file in the repo by a factor of three.
 * `schema.ts` is now a barrel that re-exports every context, so nothing that
 * imports from it had to change.
 *
 * Imports between context modules are circular by nature — a task references a
 * project, a project references a tenant, and ownership runs in both directions
 * across contexts. That is safe here because EVERY table→table reference sits
 * inside a lazy callback (`references(() => other.id)`, and the index /
 * primaryKey builders), so no cross-module value is dereferenced while the
 * modules are still evaluating. `schema.tables.test.ts` renders SQL for every
 * exported table to keep that guarantee honest.
 */


/**
 * Written and read through `resolveUsageDatabase`, which targets the operational Neon
 * account when NEON_TRANSACTIONAL_DATABASE_URL is bound. PostgreSQL cannot enforce a
 * foreign key across accounts, so every id here is a BARE value — matching
 * `transactional-migrations/0001`, which created the table without them. The
 * `.references()` this definition used to declare described constraints the live table
 * does not have.
 */
export const llmUsageLog = pgTable('llm_usage_log', {
  id:               serial('id').primaryKey(),
  tenantId:         integer('tenant_id'),
  userId:           varchar('user_id', { length: 36 }),
  llmProduct:       varchar('llm_product', { length: 32 }).notNull().default('builderforceLLM'),
  model:            varchar('model', { length: 200 }).notNull(),
  promptTokens:     integer('prompt_tokens').notNull().default(0),
  completionTokens: integer('completion_tokens').notNull().default(0),
  totalTokens:      integer('total_tokens').notNull().default(0),
  /** Prompt-cache breakdown (subset of prompt_tokens). cache_read is billed at
   *  ~0.1x input rate, cache_creation at ~1.25x — persisted so cost accounting
   *  reflects the discount instead of charging cached input at full rate. */
  cacheReadTokens:     integer('cache_read_tokens').notNull().default(0),
  cacheCreationTokens: integer('cache_creation_tokens').notNull().default(0),
  /** Hidden reasoning tokens — a SUBSET of completion_tokens (migration 1253 /
   *  transactional 0019). NULL when the vendor reports no split: OpenAI/OpenRouter
   *  send `completion_tokens_details.reasoning_tokens`, Anthropic bills extended
   *  thinking inside `output_tokens` with no separate count, so its rows stay NULL
   *  and the reasoning share is computed only over rows that could report one. */
  reasoningTokens:  integer('reasoning_tokens'),
  /** 1-based position of the call within its run's turn loop (1253 / 0019). NULL
   *  outside a loop. A folded day keeps the MAX — i.e. the run's turn count. */
  turnIndex:        integer('turn_index'),
  /** ESTIMATED tokens the advertised tool schemas cost on the call (chars/4 over the
   *  serialized tools; 1253 / 0019). NULL when the producer did not measure it. */
  toolSchemaTokens: integer('tool_schema_tokens'),
  retries:          integer('retries').notNull().default(0),
  streamed:         boolean('streamed').notNull().default(false),
  /** Caller-supplied metadata for billing trace-back ({ toolRunId, sessionId, userId, … }). */
  metadata:         jsonb('metadata').$type<Record<string, unknown>>(),
  /** Brain conversation this turn belongs to, and the mode that conversation was
   *  in when it ran (0934). Both also ride in `metadata` — the SDK's billing
   *  trace-back contract reads it there — but per-chat and per-mode spend is a
   *  product report, so it gets indexed columns rather than a JSON scan. */
  chatId:           integer('chat_id'),
  chatMode:         varchar('chat_mode', { length: 16 }).$type<'chat' | 'work'>(),
  /** The run's PIPELINE route — `full` (plan → code → verify) or `quick` (one coding
   *  pass) — and the router's score in [0, 1] (`@builderforce/pipeline-route`), migration
   *  1277 / transactional 0024. Promoted from the run's `metadata.pipelineRoute` /
   *  `routeScore`; NULL for a call whose run was not routed. */
  pipelineRoute:    varchar('pipeline_route', { length: 8 }).$type<'full' | 'quick'>(),
  routeScore:       real('route_score'),
  /** SDK-supplied Idempotency-Key — gateway will use this to dedupe retries (TTL TBD). */
  idempotencyKey:   varchar('idempotency_key', { length: 128 }),
  /** Opaque telemetry slug from `body.useCase`. Free-form; tenant taxonomy. */
  useCase:          varchar('use_case', { length: 128 }),
  /** Which `bfk_*` key authenticated this request. Null for `clk_*` / web JWT auth. */
  tenantApiKeyId:   uuid('tenant_api_key_id'),
  // Agent attribution (0096) — lets usage/cost be split CLOUD vs ON-PREM vs WEB.
  // A row with all three null is a web/SDK call.
  /** Self-hosted (on-prem) agent host that made the call. */
  agentHostId:      integer('agent_host_id'),
  /** Cloud agent run (ide_agents.id, or null for the gateway-default bucket). */
  cloudAgentRef:    varchar('cloud_agent_ref', { length: 64 }),
  /** Execution a cloud-run usage row belongs to (trace key). */
  executionId:      integer('execution_id'),
  /** Ticket (task) this spend is attributed to (0104) — the finest grain. Cost
   *  rolls up ticket → project → account. Stamped from the run's task; null for
   *  web/SDK calls. */
  taskId:           integer('task_id'),
  /** Project this spend is attributed to (0103) — lets cost roll up project →
   *  account. Stamped from the run's task→project; null for web/SDK calls. */
  projectId:        bigint('project_id', { mode: 'number' }),
  /** Authoritative cost stamped at write time from the resolved model's price
   *  (incl. cache tiers), in millicents (1/100000 USD) — see migration 0097.
   *  The dashboard sums this instead of re-pricing tokens at read time. */
  costUsdMillicents: integer('cost_usd_millicents').notNull().default(0),
  /** The `llm_traces.trace_id` for this call (migration 0125), so a superadmin
   *  can pivot from a usage/billing row to its full diagnostic trace [1299].
   *  Null for usage rows written without a trace (e.g. BYO-key passthrough). */
  traceId:          varchar('trace_id', { length: 48 }),
  /** True when this call resolved via the funded paid-overflow path (premium
   *  fallback / reliability backstop on Builderforce's own key, not a plan-pool
   *  model) — migration 0130. Metered from the tenant's
   *  AI-credit wallet so a Free tenant can't run up arbitrary spend on
   *  our keys via a tight retry loop (no code reads the old daily cap column). */
  paidOverflow:     boolean('paid_overflow').notNull().default(false),
  /** Did this row run on a PREMIUM model — an any-paid-OpenRouter id the tenant
   *  pinned explicitly, billed at vendor cost plus the flat request surcharge (0952)?
   *  A real column rather than the `metadata.premiumSurchargeMillicents` key it
   *  replaces: the daily premium cap has to SUM this on every premium request, and a
   *  jsonb key means a scan. Mirrors `paidOverflow` above, which caps a different
   *  budget (what WE fund) from the same shape. */
  premium:          boolean('premium').notNull().default(false),
  /** True when this call was served by the tenant's OWN provider credential — a
   *  BYO API key or a connected subscription (migration 0284). The platform pays
   *  nothing for these tokens, so `cost_usd_millicents` is forced to 0, and a BYO
   *  row on the on-prem / VSIX `surface` is EXEMPT from the plan token allowance
   *  (see tokenUsage.ts). BYO cloud-agent rows still count (charged). */
  byo:              boolean('byo').notNull().default(false),
  /** Connected LLM provider credential that funded a BYO call (for example
   *  'anthropic' or 'google'). Null for platform-funded calls. */
  byoProvider:      varchar('byo_provider', { length: 32 }),
  /**
   * WHICH INSTANCE of the tenant's credential paid for this row (0953) — the
   * surrogate `tenant_llm_provider_keys.id`, which is re-minted on every key
   * rotation. `byoProvider` above says which connected ACCOUNT; this says which
   * key. Both are needed: the account survives rotation, the instance does not,
   * and per-key spend is only answerable with the latter.
   *
   * A bare uuid with no `.references()` — this table is written through
   * `resolveUsageDatabase`, which may target a different Neon account, and a
   * cross-account foreign key is not enforceable. Also deliberately non-cascading:
   * deleting a credential must not rewrite the spend it already incurred.
   */
  byoCredentialId:  uuid('byo_credential_id'),
  /** Which agent modality produced this row (migration 0284): 'web' | 'vsix' |
   *  'on_prem' | 'cloud' | 'sdk'. Drives the BYO metering exemption above so
   *  own-machine (on-prem/VSIX) BYO usage is free while cloud BYO is charged. */
  surface:          varchar('surface', { length: 16 }).notNull().default('web'),
  /** What kind of call this row was (plan/code/review/verify/explore/chat/utility) —
   *  migration 1167. Stamped by every producer that knows it (the gateway from the
   *  request's `role`, a cloud run per turn); null for callers that send none. */
  role:             varchar('role', { length: 16 }),
  /**
   * How many individual LLM calls this row accounts for (migration 1180 / 0012).
   *
   * 1 for every row a writer produces. It becomes >1 only when the grain rollup folds a
   * day of calls into one row per dimension set — the ledger's answer to being both the
   * billing record (so it cannot be purged) and the operational endpoint's fastest
   * unbounded grower. Every SUMmed quantity beside it is summed by the fold, so totals
   * are unchanged; the ROW COUNT is the one thing a fold destroys, which is why
   * "how many requests" is `SUM(calls)` — see {@link usageRequestCount} — and never
   * `COUNT(*)`. `npm run check:usage-counts` enforces that.
   */
  calls:            integer('calls').notNull().default(1),
  /**
   * WHAT MEMORY DID to this row (migration 1227 / transactional 0016) — the savings
   * ledger, kept ON the usage ledger rather than beside it, so it is written by the SAME
   * single writer on the SAME call that is already being logged: no extra table and no
   * extra request.
   *
   * Two shapes of row carry it:
   *   • a REAL call (`calls` >= 1): `saved_prompt_tokens` = what compaction kept out of
   *     its prompt, `recall_prompt_tokens` = what recall added to it — reported by the
   *     run loop in the `metadata.memory` it already sends with the call.
   *   • an AVOIDED call (`calls` = 0, every spend column 0): a memory / Evermind answer
   *     or a gateway replay stood in for a model call. `savings_source` names which and
   *     the saved tokens are that call's. Zero calls, zero tokens and zero cost, so no
   *     spend rollup or request count moves because of it.
   *
   * `saved_cost_usd_millicents` is the NET list-price value — saved tokens minus the
   * recall overhead, so it can be negative — stamped at write like `cost_usd_millicents`
   * and priced at LIST even on a BYO row (the person's own key would have paid it).
   * `savings_estimated` says whether the figure was recorded (a cached answer's recorded
   * production cost, a replay's stored usage) or estimated from characters.
   */
  savingsSource:          varchar('savings_source', { length: 24 }),
  savingsEstimated:       boolean('savings_estimated').notNull().default(false),
  savedPromptTokens:      integer('saved_prompt_tokens').notNull().default(0),
  savedCompletionTokens:  integer('saved_completion_tokens').notNull().default(0),
  recallPromptTokens:     integer('recall_prompt_tokens').notNull().default(0),
  savedCostUsdMillicents: integer('saved_cost_usd_millicents').notNull().default(0),
  // ── PRD 35 §8.2 telemetry label (transactional 0025; core 1282) ───────────
  // Which entry point ran the call: vscode | web | rovr | canvas | on-prem |
  // cloud. A telemetry label only (§5 rule 3) — never branched on for behaviour.
  // NULLABLE: rows written before the migration have no label; today's cloud rows stamp
  // 'cloud', the adapters stamp their own at WS3/4/5.
  entryPoint:     varchar('entry_point', { length: 16 }),
  /** How `cost_usd_millicents` was arrived at (1380 / transactional 0035): 'estimated' =
   *  priced from the catalog at write time; 'unpriced' = no price resolved for a
   *  platform-funded, non-free model, so a 0 here is "unknown", not "free". Section 8.4 of
   *  the zero-cost-platform spec adds 'billed' to this same column. NULL on older rows. */
  costSource:     varchar('cost_source', { length: 12 }),
  /** Was the call routed by Auto (the free vendor tiers, `creditPolicy.autoOnly`)? Stamped at write
   *  time so "was this turn Auto" never has to be guessed from the model id. NULL on older rows. */
  autoRouted:     boolean('auto_routed'),
  createdAt:        timestamp('created_at').notNull().defaultNow(),
});

export const llmFailoverLog = pgTable('llm_failover_log', {
  id:        serial('id').primaryKey(),
  model:     varchar('model', { length: 200 }).notNull(),
  errorCode: integer('error_code').notNull().default(0),
  /** WHOSE cascade this was (0946). Nullable — guest/unauthenticated gateway traffic
   *  has no tenant. A BARE INTEGER with no `.references()`: this table is written
   *  through `buildTransactionalDatabase`, which targets a separate Neon account when
   *  NEON_TRANSACTIONAL_DATABASE_URL is bound, and PostgreSQL cannot enforce a foreign
   *  key across accounts. Same rule the rest of the operational ledger follows. */
  tenantId:  integer('tenant_id'),
  /** The coarse failure CLASS the dispatcher already computed — `auth`, `rate_limit`,
   *  `timeout`, `server_error`, `embedded`, … (0946). Without it an expired credential
   *  and a saturated free tier are the same row, which is why provider auth alerts had
   *  to live in KV instead of being derived from (and recovered from) this history. */
  kind:      varchar('kind', { length: 24 }),
  /** Per-REQUEST correlation id (0946). Every attempt in one cascade shares it, so
   *  "this request failed over four times" is a GROUP BY rather than an inference from
   *  adjacent timestamps. */
  requestId: varchar('request_id', { length: 64 }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});


/**
 * Per-vendor health-probe results. One row per run. `modelsJson` is a JSONB
 * array of `{ model, ok, status, latencyMs, error? }`. Declared `jsonb` to match
 * the live column created by migration 0050 (was previously mis-declared `text`,
 * a schema-drift item [1449]); the pg driver auto-decodes JSONB to a JS array.
 * Used by the admin UI vendor cards and the vendor-health operation.
 */
export const llmHealthProbes = pgTable('llm_health_probes', {
  id:           serial('id').primaryKey(),
  vendor:       varchar('vendor', { length: 32 }).notNull(),
  status:       varchar('status', { length: 16 }).notNull(),
  probedCount:  integer('probed_count').notNull().default(0),
  okCount:      integer('ok_count').notNull().default(0),
  failedCount:  integer('failed_count').notNull().default(0),
  latencyMs:    integer('latency_ms').notNull().default(0),
  modelsJson:   jsonb('models_json')
    .$type<Array<{ model: string; ok: boolean; status: number; latencyMs: number; error?: string }>>()
    .notNull().default([]),
  trigger:      varchar('trigger', { length: 16 }).notNull(),
  createdAt:    timestamp('created_at').notNull().defaultNow(),
});


/**
 * Full per-call diagnostic trace for every BuilderLLM gateway request — one row
 * per LLM call, keyed by the authoritative `traceId` (`llm-<uuid>`) the gateway
 * generates. The trace id (and ONLY the trace id) is echoed to the caller; the
 * full details captured here NEVER leave the builder side — they exist solely
 * for superadmin diagnostics (who called, how long, every model attempt, every
 * exception, the candidate chain, and the request/response bodies). Written
 * fire-and-forget (ctx.waitUntil) so tracing never adds latency. JSON columns
 * are `text` per this schema's convention (the pg driver decodes at read time).
 */
export const llmTraces = pgTable('llm_traces', {
  id:                serial('id').primaryKey(),
  traceId:           varchar('trace_id', { length: 48 }).notNull().unique(),
  tenantId:          integer('tenant_id').references(() => tenants.id, { onDelete: 'set null' }),
  userId:            varchar('user_id', { length: 36 }),
  agentHostId:            integer('agent_host_id'),
  /** The cloud execution this call served (0949) — scalar id, no FK (this table
   *  lives in the operational database). Null for every non-run surface. It is the
   *  join key behind a run's structured model+token turns and their trace deep-link. */
  executionId:       integer('execution_id'),
  tenantApiKeyId:    uuid('tenant_api_key_id'),
  llmProduct:        varchar('llm_product', { length: 32 }),
  /** chat | image | ide-chat | brain | dataset-gen | agent | cloud | knowledge-ai | legal-ai */
  surface:           varchar('surface', { length: 16 }).notNull().default('chat'),
  effectivePlan:     varchar('effective_plan', { length: 8 }),
  premiumOverride:   boolean('premium_override').notNull().default(false),
  resolvedModel:     varchar('resolved_model', { length: 200 }),
  resolvedVendor:    varchar('resolved_vendor', { length: 32 }),
  /** Final HTTP status returned to the caller. */
  status:            integer('status'),
  success:           boolean('success').notNull().default(false),
  /** success | cascade_exhausted | all_cooldown | subrequest_exhausted | strict_unavailable | schema_nonconforming */
  outcome:           varchar('outcome', { length: 32 }),
  /** rate_limit | timeout | auth | server_error | mixed | none */
  classification:    varchar('classification', { length: 16 }),
  attemptCount:      integer('attempt_count').notNull().default(0),
  retries:           integer('retries').notNull().default(0),
  schemaRetries:     integer('schema_retries').notNull().default(0),
  durationMs:        integer('duration_ms').notNull().default(0),
  promptTokens:      integer('prompt_tokens').notNull().default(0),
  completionTokens:  integer('completion_tokens').notNull().default(0),
  totalTokens:       integer('total_tokens').notNull().default(0),
  useCase:           varchar('use_case', { length: 128 }),
  idempotencyKey:    varchar('idempotency_key', { length: 128 }),
  /** Caller's own x-request-id / x-correlation-id, for cross-referencing. */
  consumerRequestId: varchar('consumer_request_id', { length: 128 }),
  requestIp:         varchar('request_ip', { length: 64 }),
  origin:            varchar('origin', { length: 255 }),
  userAgent:         text('user_agent'),
  streamed:          boolean('streamed').notNull().default(false),
  errorMessage:      text('error_message'),
  /** JSON-as-text detail blobs (superadmin-only). */
  requestShape:      text('request_shape'),
  candidateChain:    text('candidate_chain'),
  attempts:          text('attempts'),       // [{ model, vendor, status, kind, durationMs, error }]
  requestBody:       text('request_body'),    // full messages (verbatim, builder-side only)
  responseBody:      text('response_body'),   // final completion or error envelope
  callerMetadata:    text('caller_metadata'),
  createdAt:         timestamp('created_at').notNull().defaultNow(),
});

/**
 * Specialist eval cases (1257, cost lever E2) — the held-out eval set of one narrow
 * job: the exact chat request the job sent, captured (sampled, capped per job,
 * redacted) and the frontier reference model's output for it, filled once by the
 * weekly sweep. Reader/writer: `application/llm/specialists/evalCaseStore.ts`.
 */
export const llmSpecialistEvalCases = pgTable('llm_specialist_eval_cases', {
  id:              serial('id').primaryKey(),
  tenantId:        integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  jobId:           varchar('job_id', { length: 64 }).notNull(),
  inputHash:       varchar('input_hash', { length: 64 }).notNull(),
  /** JSON `{ messages, max_tokens?, response_format? }` — replayed verbatim. */
  request:         text('request').notNull(),
  referenceOutput: text('reference_output'),
  referenceModel:  varchar('reference_model', { length: 200 }),
  capturedAt:      timestamp('captured_at').notNull().defaultNow(),
  referencedAt:    timestamp('referenced_at'),
}, (t) => ({
  jobInput: uniqueIndex('uq_llm_specialist_eval_cases_job_input').on(t.jobId, t.inputHash),
}));

/**
 * Specialist admissions (1257, cost lever E2) — a small model admitted for ONE job
 * at ≥ the frontier-parity bar on that job's eval set. Re-scored weekly; drift
 * stamps `revokedAt`. A platform fact about a model, the same for every tenant.
 * Reader/writer: `application/llm/specialists/admissionStore.ts`.
 */
export const llmSpecialistAdmissions = pgTable('llm_specialist_admissions', {
  id:            serial('id').primaryKey(),
  jobId:         varchar('job_id', { length: 64 }).notNull(),
  model:         varchar('model', { length: 200 }).notNull(),
  dataset:       varchar('dataset', { length: 200 }).notNull(),
  cases:         integer('cases').notNull(),
  score:         real('score').notNull(),
  frontierScore: real('frontier_score').notNull(),
  frontierModel: varchar('frontier_model', { length: 200 }),
  admittedAt:    timestamp('admitted_at').notNull().defaultNow(),
  evaluatedAt:   timestamp('evaluated_at').notNull().defaultNow(),
  revokedAt:     timestamp('revoked_at'),
  revokeReason:  varchar('revoke_reason', { length: 64 }),
}, (t) => ({
  active: uniqueIndex('uq_llm_specialist_admissions_active').on(t.jobId, t.model).where(sql`revoked_at IS NULL`),
}));


// Anonymous landing-page prompts (0128) — durable, cross-device handoff of a
// prompt typed before signup. Claimed on first authenticated request. No tenant
// scope (the user has none yet).
export const pendingPrompts = pgTable('pending_prompts', {
  id:         uuid('id').primaryKey().defaultRandom(),
  anonId:     varchar('anon_id', { length: 64 }).notNull(),
  prompt:     text('prompt').notNull(),
  path:       varchar('path', { length: 512 }),
  userId:     varchar('user_id', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
  createdAt:  timestamp('created_at').notNull().defaultNow(),
  expiresAt:  timestamp('expires_at').notNull(),
  claimedAt:  timestamp('claimed_at'),
});


/**
 * Platform personas — admin-managed personas (CRUD in Platform Admin).
 * Merged with built-in personas for marketplace display.
 */
export const platformPersonas = pgTable('platform_personas', {
  id:             serial('id').primaryKey(),
  name:           varchar('name', { length: 255 }).notNull(),
  slug:           varchar('slug', { length: 255 }).notNull().unique(),
  description:    text('description'),
  voice:          varchar('voice', { length: 500 }),
  perspective:    varchar('perspective', { length: 500 }),
  decisionStyle:  varchar('decision_style', { length: 500 }),
  outputPrefix:   varchar('output_prefix', { length: 50 }),
  capabilities:   text('capabilities'), // JSON array
  tags:           text('tags'),         // JSON array
  psychometric:   text('psychometric'), // JSON PsychometricProfile (Pro), null = none
  source:         varchar('source', { length: 50 }).notNull().default('builtin'),
  author:         varchar('author', { length: 255 }),
  active:         boolean('active').notNull().default(true),
  createdAt:      timestamp('created_at').notNull().defaultNow(),
  updatedAt:      timestamp('updated_at').notNull().defaultNow(),
});


/**
 * ONE CAPTURED VERDICT about a Brain chat (migration 1178).
 *
 * The step rows in `brain_chat_messages` (role 'tool', metadata kind 'step') are PER-STEP
 * and say what happened. This is per-CAPTURE and says what
 * it meant: the surface the run was on, the cause the capture concluded ("tool budget",
 * "nobody staffed", "model refused"), and the full report — token/tool pressure, the model
 * turns, the error steps, the staffing summary — as one JSON document.
 *
 * `likelyCause` is a COLUMN rather than a path inside `report` on purpose: the reports'
 * value is partly cross-chat ("how often is this the reason?"), and that question must be
 * an index scan, not a jsonb extraction per row.
 *
 * `capturedAt` is the client's instant, `createdAt` the server's. Keeping both means a
 * slow upload cannot reorder captures relative to when they were actually taken.
 */
export const brainChatDiagnostics = pgTable('brain_chat_diagnostics', {
  id:            serial('id').primaryKey(),
  chatId:        integer('chat_id').notNull().references(() => brainChats.id, { onDelete: 'cascade' }),
  /** Scoped so a cross-chat question ("which cause is this workspace hitting?") never
   *  reaches another tenant's rows — the chat alone would make that a join. */
  tenantId:      integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  /** Where the run was: 'vscode' | 'canvas' | 'web' | … (the capturer's own vocabulary). */
  surface:       varchar('surface', { length: 32 }).notNull(),
  /** The report's own shape version — a reader that does not know it can say so instead
   *  of mis-reading fields that moved. */
  schemaVersion: integer('schema_version').notNull().default(1),
  /** The capture's verdict, e.g. 'tool_budget' | 'no_staffed_agent' | 'stream_error'.
   *  Null when the capture could not name one — which is itself worth recording. */
  likelyCause:   varchar('likely_cause', { length: 64 }),
  capturedAt:    timestamp('captured_at', { withTimezone: true }).notNull(),
  report:        jsonb('report').notNull(),
  createdAt:     timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('idx_brain_chat_diagnostics_chat').on(t.chatId, t.id),
  index('idx_brain_chat_diagnostics_cause').on(t.tenantId, t.likelyCause),
]);


// ---------------------------------------------------------------------------
// Prompt Library — versioned prompt templates with a public gallery
// (Composite uniqueness/PKs are enforced in migration 0069. These tables use
//  the plain object form so the schema-drift parser captures them discretely.)
// ---------------------------------------------------------------------------

/**
 * A prompt template. Authored within a tenant; publishable to a public gallery
 * (visibility='public') that anyone can browse and "use". The body lives in
 * prompt_library_versions (immutable, versioned); current_version points at the
 * active one. Unique (tenant_id, slug) is enforced by migration 0069.
 */
export const promptLibraryEntries = pgTable('prompt_library_entries', {
  id:             uuid('id').primaryKey().defaultRandom(),
  tenantId:       integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  segmentId: uuid('segment_id').references(() => segments.id, { onDelete: 'cascade' }),  // DB NOT NULL via trigger (0056); optional in TS so single-mode writes need no change
  slug:           varchar('slug', { length: 255 }).notNull(),
  title:          varchar('title', { length: 255 }).notNull(),
  description:    text('description'),
  category:       varchar('category', { length: 100 }),
  /** JSON array of tag strings, stored as text. */
  tags:           text('tags').notNull().default('[]'),
  /** 'private' | 'tenant' | 'public' */
  visibility:     varchar('visibility', { length: 16 }).notNull().default('private'),
  authorUserId:   varchar('author_user_id', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
  authorName:     varchar('author_name', { length: 255 }),
  currentVersion: integer('current_version').notNull().default(1),
  usageCount:     integer('usage_count').notNull().default(0),
  starCount:      integer('star_count').notNull().default(0),
  isFeatured:     boolean('is_featured').notNull().default(false),
  /** Archive (PRD 47 §3.3). NULL = active; archived prompts disappear from the
   *  default list but keep their version/star rows. */
  archivedAt:     timestamp('archived_at'),
  createdAt:      timestamp('created_at').notNull().defaultNow(),
  updatedAt:      timestamp('updated_at').notNull().defaultNow(),
});


/** Immutable version of a prompt entry's body. Unique (entry_id, version) in 0069. */
export const promptLibraryVersions = pgTable('prompt_library_versions', {
  id:        uuid('id').primaryKey().defaultRandom(),
  entryId:   uuid('entry_id').notNull().references(() => promptLibraryEntries.id, { onDelete: 'cascade' }),
  version:   integer('version').notNull(),
  body:      text('body').notNull(),
  /** JSON array of { name, description, default } variable descriptors. */
  variables: text('variables').notNull().default('[]'),
  model:     varchar('model', { length: 255 }),
  notes:     text('notes'),
  createdBy: varchar('created_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});


/** Per-user star ("like") on a prompt entry. PK (entry_id, user_id) in 0069. */
export const promptLibraryStars = pgTable('prompt_library_stars', {
  entryId:   uuid('entry_id').notNull().references(() => promptLibraryEntries.id, { onDelete: 'cascade' }),
  userId:    varchar('user_id', { length: 36 }).notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});


export const securityVendors = pgTable('security_vendors', {
  id:             uuid('id').primaryKey().defaultRandom(),
  tenantId:       integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  segmentId:      uuid('segment_id').references(() => segments.id, { onDelete: 'cascade' }),
  name:           varchar('name', { length: 255 }).notNull(),
  purpose:        text('purpose'),
  region:         varchar('region', { length: 100 }),
  dataClasses:    text('data_classes'),
  isSubprocessor: boolean('is_subprocessor').notNull().default(false),
  dpaStatus:      varchar('dpa_status', { length: 20 }).notNull().default('pending'),
  dpaUrl:         varchar('dpa_url', { length: 1000 }),
  renewalDate:    timestamp('renewal_date'),
  contactEmail:   varchar('contact_email', { length: 255 }),
  website:        varchar('website', { length: 500 }),
  notes:          text('notes'),
  createdAt:      timestamp('created_at').notNull().defaultNow(),
  updatedAt:      timestamp('updated_at').notNull().defaultNow(),
});


export const securityTrainings = pgTable('security_trainings', {
  id:             uuid('id').primaryKey().defaultRandom(),
  tenantId:       integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  segmentId:      uuid('segment_id').references(() => segments.id, { onDelete: 'cascade' }),
  userId:         varchar('user_id', { length: 64 }),
  userName:       varchar('user_name', { length: 255 }).notNull(),
  userEmail:      varchar('user_email', { length: 255 }),
  trainingType:   varchar('training_type', { length: 40 }).notNull(),
  trainingName:   varchar('training_name', { length: 255 }).notNull(),
  completedAt:    timestamp('completed_at'),
  dueDate:        timestamp('due_date'),
  status:         varchar('status', { length: 20 }).notNull().default('not_started'),
  certificateUrl: varchar('certificate_url', { length: 1000 }),
  notes:          text('notes'),
  createdAt:      timestamp('created_at').notNull().defaultNow(),
  updatedAt:      timestamp('updated_at').notNull().defaultNow(),
});


// ---------------------------------------------------------------------------
// Personality LEARNING + TRACKING (migration 0324, Gaps 6 & 7).
//   personalityEvents      — one row each time a personality/persona is applied to a
//                            run; the durable spine the /api/personality events
//                            endpoint + PersonalityUsagePanel read.
//   traitReinforcements    — proposed/applied/dismissed outcome-driven trait nudges
//                            with full provenance (vector before/after), so the
//                            static trait vector can self-update reversibly + audited.
// ---------------------------------------------------------------------------

/** Which personality was applied to a run (agent, run/session, source, summary). */
export const personalityEvents = pgTable('personality_events', {
  id:                serial('id').primaryKey(),
  tenantId:          integer('tenant_id').references(() => tenants.id, { onDelete: 'set null' }),
  /** ide_agents.id (== run_model_outcomes.cloud_agent_ref) whose personality applied. */
  agentRef:          varchar('agent_ref', { length: 64 }).notNull(),
  /** The run: executionId for cloud runs; runId/sessionKey for the embedded runner. */
  executionId:       integer('execution_id'),
  runId:             varchar('run_id', { length: 128 }),
  sessionKey:        varchar('session_key', { length: 255 }),
  /** 'agent' | 'persona' | 'blended' | a raw profile source. */
  profileSource:     varchar('profile_source', { length: 24 }).notNull().default('agent'),
  /** JSON string[] of the persona/agent names applied. */
  personaIds:        text('persona_ids'),
  directivesSummary: text('directives_summary'),
  directiveCount:    integer('directive_count').notNull().default(0),
  thinkLevel:        varchar('think_level', { length: 16 }),
  reasoningLevel:    varchar('reasoning_level', { length: 8 }),
  temperature:       real('temperature'),
  createdAt:         timestamp('created_at').notNull().defaultNow(),
});


/** A proposed/applied/dismissed outcome-driven trait reinforcement (reversible). */
export const traitReinforcements = pgTable('trait_reinforcements', {
  id:            serial('id').primaryKey(),
  tenantId:      integer('tenant_id').references(() => tenants.id, { onDelete: 'set null' }),
  agentRef:      varchar('agent_ref', { length: 64 }).notNull(),
  /** 'proposed' | 'applied' | 'dismissed'. */
  status:        varchar('status', { length: 16 }).notNull().default('proposed'),
  /** JSON Record<dimensionId, number> — the bounded per-dimension nudges. */
  deltas:        text('deltas').notNull(),
  /** JSON string[] — the reason for each nudge. */
  rationale:     text('rationale'),
  basedOnRuns:   integer('based_on_runs').notNull().default(0),
  windowDays:    integer('window_days').notNull().default(0),
  /** Reversibility: the exact vector before/after the change (after null until applied). */
  vectorBefore:  text('vector_before'),
  vectorAfter:   text('vector_after'),
  autoApplied:   boolean('auto_applied').notNull().default(false),
  proposedAt:    timestamp('proposed_at').notNull().defaultNow(),
  decidedAt:     timestamp('decided_at'),
  decidedBy:     varchar('decided_by', { length: 128 }),
});


/**
 * Server-backed personas marketplace (migration 0203). Mirrors the prompt library
 * (promptLibraryEntries): tenant-scoped persona rows with a PUBLIC visibility tier
 * so a tenant can publish a persona others browse + install. The `persona` JSON is
 * the persona body the editor uses ({ voice, perspective, decisionStyle,
 * outputPrefix, capabilities[], systemDirectives? }). Distinct from
 * `platformPersonas` (admin-managed builtins) — this is user-published content.
 * Public `slug` is globally unique (partial unique index, see 0203).
 */
export const marketplacePersonas = pgTable('marketplace_personas', {
  id:           uuid('id').primaryKey().defaultRandom(),
  tenantId:     integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  createdBy:    varchar('created_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
  name:         varchar('name', { length: 255 }).notNull(),
  slug:         varchar('slug', { length: 255 }).notNull(),
  description:  text('description'),
  category:     varchar('category', { length: 100 }),
  /** JSON array of tag strings, stored as text (mirrors promptLibraryEntries.tags). */
  tags:         text('tags').notNull().default('[]'),
  /** Persona body: { voice, perspective, decisionStyle, outputPrefix, capabilities[], systemDirectives? }. */
  persona:      jsonb('persona').notNull().default(sql`'{}'::jsonb`),
  /** JSON PsychometricProfile (Pro) — the behaviour-bearing trait vector; null = none. Compiled at run time. */
  psychometric: text('psychometric'),
  /** 'private' | 'tenant' | 'public' */
  visibility:   varchar('visibility', { length: 16 }).notNull().default('private'),
  authorName:   varchar('author_name', { length: 255 }),
  installCount: integer('install_count').notNull().default(0),
  likeCount:    integer('like_count').notNull().default(0),
  /** Archive (PRD 47 §3.3). NULL = active; a persona the owner shelved keeps
   *  its published row but drops out of the default list. */
  archivedAt:   timestamp('archived_at'),
  createdAt:    timestamp('created_at').notNull().defaultNow(),
  updatedAt:    timestamp('updated_at').notNull().defaultNow(),
}, (t) => ({
  byTenant:   index('idx_marketplace_personas_tenant').on(t.tenantId),
}));


/** Training expectation: a document assigned to a user with an optional due date. */
export const knowledgeTrainingAssignments = pgTable('knowledge_training_assignments', {
  id:          uuid('id').primaryKey().defaultRandom(),
  tenantId:    integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  documentId:  uuid('document_id').notNull().references(() => knowledgeDocuments.id, { onDelete: 'cascade' }),
  userId:      varchar('user_id', { length: 36 }).notNull().references(() => users.id, { onDelete: 'cascade' }),
  assignedBy:  varchar('assigned_by', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
  dueAt:       timestamp('due_at'),
  createdAt:   timestamp('created_at').notNull().defaultNow(),
}, (t) => ({
  uqTraining: uniqueIndex('uq_knowledge_training').on(t.documentId, t.userId),
}));


/** Polymorphic AI evaluation of a proposal (a bid) OR a deliverable proposal —
 *  the LLM-as-judge (semanticEval) verdict scoring it against the posting's
 *  requirements/acceptance criteria. History-preserving (one row per eval run). */
export const proposalEvaluations = pgTable('proposal_evaluations', {
  id:                 varchar('id', { length: 36 }).primaryKey(),
  tenantId:           integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  subjectType:        varchar('subject_type', { length: 20 }).notNull(),   // job_proposal|deliverable
  subjectId:          varchar('subject_id', { length: 36 }).notNull(),
  /** The posting the bid was against — `job_postings.id`, owned by the hiring
   *  domain. An id and not a `.references()`: §3 routes cross-domain references by
   *  id, and the FK itself is declared in migration 0293. */
  jobId:              varchar('job_id', { length: 36 }),
  faithfulness:       real('faithfulness'),
  answerRelevance:    real('answer_relevance'),
  contextRelevance:   real('context_relevance'),
  hallucinationRate:  real('hallucination_rate'),
  overall:            real('overall').notNull().default(0),                // 0..1 composite
  method:             varchar('method', { length: 10 }).notNull().default('lexical'), // llm|lexical
  summary:            text('summary'),
  evaluatedByUserId:  varchar('evaluated_by_user_id', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
  createdAt:          timestamp('created_at').notNull().defaultNow(),
}, (t) => ({
  bySubject: index('idx_proposal_evals_subject').on(t.subjectType, t.subjectId),
  byTenant:  index('idx_proposal_evals_tenant').on(t.tenantId, t.createdAt),
}));


/** Training dataset for an IDE project (0022). */
export const ideDatasets = pgTable('ide_datasets', {
  id:               text('id').primaryKey(),
  projectId:        bigint('project_id', { mode: 'number' }).notNull().references(() => projects.id, { onDelete: 'cascade' }),
  name:             text('name').notNull(),
  description:      text('description'),
  capabilityPrompt: text('capability_prompt').notNull(),
  r2Key:            text('r2_key').notNull().default(''),
  exampleCount:     integer('example_count').notNull().default(0),
  status:           text('status').notNull().default('pending'),
  // GOVERNANCE (0936). What the corpus is ALLOWED to be, so `POST /training` can refuse a
  // use the classification forbids — the one path where the mistake cannot be undone,
  // because weights cannot be un-trained. Shapes are owned by
  // `@builderforce/creation-canvas-contract/dataGovernance`; NULL means "nobody
  // classified this", which the gate reads exactly as it reads today's rows.
  classifications:  jsonb('classifications').$type<ColumnClassification[]>(),
  usePolicy:        jsonb('use_policy').$type<DatasetUsePolicy>(),
  /** The canvas object and session this corpus was promoted from, so a refusal can name
   *  the CARD a person has to fix rather than an opaque dataset id. */
  sourceSessionId:  text('source_session_id'),
  sourceObjectId:   text('source_object_id'),
  /** The Own Model journey this dataset starts (1422, own-model.md §4a): minted here, copied onward. */
  traceId:          varchar('trace_id', { length: 32 }),
  createdAt:        timestamp('created_at').notNull().defaultNow(),
  updatedAt:        timestamp('updated_at').notNull().defaultNow(),
}, (t) => ({
  byProject: index('idx_ide_datasets_project_id').on(t.projectId),
}));


/** A fine-tune run and its eval scorecard (0022, eval columns added in 0323). */
export const ideTrainingJobs = pgTable('ide_training_jobs', {
  id:                    text('id').primaryKey(),
  projectId:             bigint('project_id', { mode: 'number' }).notNull().references(() => projects.id, { onDelete: 'cascade' }),
  datasetId:             text('dataset_id').references(() => ideDatasets.id, { onDelete: 'set null' }),
  baseModel:             text('base_model').notNull(),
  loraRank:              integer('lora_rank').notNull().default(8),
  epochs:                integer('epochs').notNull().default(3),
  batchSize:             integer('batch_size').notNull().default(4),
  learningRate:          real('learning_rate').notNull().default(0.0002),
  status:                text('status').notNull().default('pending'),
  currentEpoch:          integer('current_epoch').notNull().default(0),
  currentLoss:           real('current_loss'),
  /** DEPRECATED (1422): replaced by `outputArtifactId`; dropped in the Own Model contract push. */
  r2ArtifactKey:         text('r2_artifact_key'),
  /** `TrainMethod` (@builderforce/model-artifact registry data): rag-index | lora | cpt | full (1422). */
  method:                varchar('method', { length: 16 }).notNull().default('lora'),
  /** `TrainExecutor` (registry data): browser-webgpu | notebook | bfi-local (1422). */
  executor:              varchar('executor', { length: 24 }).notNull().default('browser-webgpu'),
  /** `model_artifacts.id` (models.ts). A plain id: the FK (ON DELETE SET NULL) is declared in migration 1422. */
  baseArtifactId:        uuid('base_artifact_id'),
  /** `model_artifacts.id` (models.ts). A plain id: the FK (ON DELETE SET NULL) is declared in migration 1422. */
  outputArtifactId:      uuid('output_artifact_id'),
  /** `ArtifactFormat` the job was created to write (1425); null on an older row = the registry default. */
  outputFormat:          varchar('output_format', { length: 24 }),
  /** The Own Model journey trace, copied from the dataset (1422, own-model.md §4a). */
  traceId:               varchar('trace_id', { length: 32 }),
  errorMessage:          text('error_message'),
  evalScore:             real('eval_score'),
  evalCodeCorrectness:   real('eval_code_correctness'),
  evalReasoningQuality:  real('eval_reasoning_quality'),
  evalHallucinationRate: real('eval_hallucination_rate'),
  evalDetails:           text('eval_details'),
  evaluatedAt:           timestamp('evaluated_at'),
  createdAt:             timestamp('created_at').notNull().defaultNow(),
  updatedAt:             timestamp('updated_at').notNull().defaultNow(),
}, (t) => ({
  byProject: index('idx_ide_training_jobs_project_id').on(t.projectId),
}));


/** Streamed per-step log lines for a training job (0022). */
export const ideTrainingLogs = pgTable('ide_training_logs', {
  id:        text('id').primaryKey(),
  jobId:     text('job_id').notNull().references(() => ideTrainingJobs.id, { onDelete: 'cascade' }),
  epoch:     integer('epoch'),
  step:      integer('step'),
  loss:      real('loss'),
  message:   text('message').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (t) => ({
  /** A job's lines in order: the log list, and the stream's seek past its cursor (1432). */
  byJobCreated: index('idx_ide_training_logs_job_created').on(t.jobId, t.createdAt),
}));

// ═══ PRD 20 §5 step 2 — target-schema tables ═══
//
// Agents & runtime — the platform's ten remaining targets (PRD 20 §3.2).
//
// 75 source tables in → 40 out, 28 absorbed by the kernel: every execution,
// attempt and step is a `runs` row in one self-referencing tree, every dispatch
// is a `deliveries` row, every model-usage number is a `metric_fact`.
//
// One flattening move ran here (§3.2): `agent_host_projects` was ≤3 payload
// columns — the thin move — so it is a JSONB key on the host rather than a table.
//
// THE REMAINING CACHES ARE SEPARATE TABLES ON PURPOSE. `enrichment_cache`,
// `geocoder_cache` and `model_locks` look like one shape and are not: they differ
// in key derivation, eviction rule and correctness consequence, and a shared
// cache table would need every one of those as a nullable column — the
// null-padded union §2.2 forbids. They are also NOT `getOrSetCached` L1+L2
// replacements: that primitive is the read-through for tenant-scoped reads, and
// these are cross-tenant, provider-priced, long-lived stores whose whole value is
// that they survive an isolate.
//
// `answer_cache` was the fourth and is gone (migration 1239): live Q&A cache is
// `project_facts` (`qa:v2:` keys).

/** A cached enrichment result. Keyed by the provider request, because the SPEND
 *  is what is being avoided — a miss costs money, not just latency. */
export const enrichmentCache = pgTable('enrichment_cache', {
  id:          serial('id').primaryKey(),
  tenantId:    integer('tenant_id'),
  provider:    varchar('provider', { length: 64 }).notNull(),
  requestHash: varchar('request_hash', { length: 64 }).notNull(),
  payload:     jsonb('payload'),
  /** What the call would have cost, so the saving is reportable rather than
   *  asserted. */
  costCentsAvoided: integer('cost_cents_avoided').notNull().default(0),
  hitCount:    integer('hit_count').notNull().default(0),
  expiresAt:   timestamp('expires_at'),
  createdAt:   timestamp('created_at').notNull().defaultNow(),
  updatedAt:   timestamp('updated_at').notNull().defaultNow(),
}, (t) => [
  uniqueIndex('uq_enrichment_cache_request').on(t.provider, t.requestHash),
  index('idx_enrichment_cache_expiry').on(t.expiresAt),
]);

/** A cached geocode. Genuinely global — an address resolves to the same point
 *  for every tenant — and long-lived, which is why it outlives any isolate cache. */
export const geocoderCache = pgTable('geocoder_cache', {
  id:         serial('id').primaryKey(),
  tenantId:   integer('tenant_id'),
  queryHash:  varchar('query_hash', { length: 64 }).notNull(),
  query:      varchar('query', { length: 500 }),
  latitude:   numeric('latitude', { precision: 9, scale: 6 }),
  longitude:  numeric('longitude', { precision: 9, scale: 6 }),
  country:    varchar('country', { length: 2 }),
  region:     varchar('region', { length: 120 }),
  locality:   varchar('locality', { length: 160 }),
  provider:   varchar('provider', { length: 48 }),
  hitCount:   integer('hit_count').notNull().default(0),
  createdAt:  timestamp('created_at').notNull().defaultNow(),
}, (t) => [
  uniqueIndex('uq_geocoder_cache_query').on(t.queryHash),
]);

/** A lock held on a model, so two runs do not contend for a rate-limited pool.
 *  Not a cache at all — the row's VALUE is its existence, and its correctness
 *  consequence is a 429 rather than a slower response. */
export const modelLocks = pgTable('model_locks', {
  id:         serial('id').primaryKey(),
  tenantId:   integer('tenant_id'),
  model:      varchar('model', { length: 96 }).notNull(),
  poolKey:    varchar('pool_key', { length: 96 }).notNull().default('default'),
  holderRef:  varchar('holder_ref', { length: 64 }).notNull(),
  acquiredAt: timestamp('acquired_at').notNull().defaultNow(),
  /** A lock with no expiry is a deadlock waiting for a crash. */
  expiresAt:  timestamp('expires_at').notNull(),
  releasedAt: timestamp('released_at'),
  createdAt:  timestamp('created_at').notNull().defaultNow(),
}, (t) => [
  uniqueIndex('uq_model_locks_pool').on(t.model, t.poolKey),
  index('idx_model_locks_expiry').on(t.expiresAt),
]);

/** One tool call an agent made inside a run. Distinct from the `runs` tree: a
 *  tool call is not an execution, it is an interaction WITHIN one, and it is the
 *  grain a cost or a refusal investigation actually needs. */
export const aiToolCalls = pgTable('ai_tool_calls', {
  id:         bigserial('id', { mode: 'number' }).primaryKey(),
  tenantId:   integer('tenant_id').notNull(),
  runRef:     varchar('run_ref', { length: 64 }),
  messageRef: varchar('message_ref', { length: 64 }),
  /** The ADVERTISED tool name, which is what the prompt contract asserts on. */
  toolName:   varchar('tool_name', { length: 96 }).notNull(),
  arguments:  jsonb('arguments'),
  result:     jsonb('result'),
  /** 'ok' | 'error' | 'refused' | 'timeout'. */
  outcome:    varchar('outcome', { length: 16 }).notNull().default('ok'),
  error:      text('error'),
  latencyMs:  integer('latency_ms'),
  calledAt:   timestamp('called_at').notNull().defaultNow(),
}, (t) => [
  index('idx_ai_tool_calls_run').on(t.tenantId, t.runRef, t.calledAt),
  index('idx_ai_tool_calls_tool').on(t.tenantId, t.toolName, t.outcome),
]);

/** A usage record, at the grain the vendor bills at. Rolled up into
 *  `metric_facts` for charts and into `ledger_entries` for spend — this is the
 *  underlying evidence both are derived from, which is what makes a bill
 *  reconcilable rather than merely reported. */
export const aiUsageRecords = pgTable('ai_usage_records', {
  id:           bigserial('id', { mode: 'number' }).primaryKey(),
  tenantId:     integer('tenant_id').notNull(),
  runRef:       varchar('run_ref', { length: 64 }),
  vendor:       varchar('vendor', { length: 48 }).notNull(),
  model:        varchar('model', { length: 96 }).notNull(),
  /** Whether the tenant's own key paid for it — a BYO row costs the platform 0,
   *  which is why ranking BYO usage by cost reports nothing and ranking it by
   *  tokens reports the truth. */
  isByo:        boolean('is_byo').notNull().default(false),
  inputTokens:  integer('input_tokens').notNull().default(0),
  outputTokens: integer('output_tokens').notNull().default(0),
  cachedTokens: integer('cached_tokens').notNull().default(0),
  costCents:    numeric('cost_cents', { precision: 14, scale: 4 }).notNull().default('0'),
  latencyMs:    integer('latency_ms'),
  occurredAt:   timestamp('occurred_at').notNull().defaultNow(),
}, (t) => [
  index('idx_ai_usage_records_tenant').on(t.tenantId, t.occurredAt),
  index('idx_ai_usage_records_model').on(t.tenantId, t.vendor, t.model, t.occurredAt),
]);

/** A classification of one inbound email. The message is a kernel `messages`
 *  row; this is what the classifier decided and on which model, so a
 *  re-classification is comparable rather than an unexplained change of mind. */
export const aiEmailClassifications = pgTable('ai_email_classifications', {
  id:         serial('id').primaryKey(),
  tenantId:   integer('tenant_id').notNull(),
  messageRef: varchar('message_ref', { length: 64 }).notNull(),
  /** 'lead' | 'support' | 'billing' | 'spam' | 'internal' | 'other'. */
  label:      varchar('label', { length: 32 }).notNull(),
  confidence: numeric('confidence', { precision: 4, scale: 2 }),
  intent:     varchar('intent', { length: 96 }),
  entities:   jsonb('entities'),
  model:      varchar('model', { length: 96 }),
  /** Set when a human overruled it — the only signal a routing classifier can
   *  learn from. */
  correctedLabel: varchar('corrected_label', { length: 32 }),
  correctedBy: varchar('corrected_by', { length: 64 }),
  classifiedAt: timestamp('classified_at').notNull().defaultNow(),
}, (t) => [
  uniqueIndex('uq_ai_email_classifications_message').on(t.tenantId, t.messageRef, t.model),
  index('idx_ai_email_classifications_label').on(t.tenantId, t.label, t.classifiedAt),
]);

/** A call handled by a voice agent. The recording and transcript are `artifacts`
 *  derived from one another; this is the call's own shape. */
export const aiVoiceAgentCalls = pgTable('ai_voice_agent_calls', {
  id:          serial('id').primaryKey(),
  tenantId:    integer('tenant_id').notNull(),
  objectId:    uuid('object_id').references(() => objects.id, { onDelete: 'cascade' }),
  agentRef:    varchar('agent_ref', { length: 64 }),
  phoneNumberRef: varchar('phone_number_ref', { length: 64 }),
  direction:   varchar('direction', { length: 12 }).notNull().default('inbound'),
  counterparty: varchar('counterparty', { length: 40 }),
  startedAt:   timestamp('started_at'),
  endedAt:     timestamp('ended_at'),
  durationSec: integer('duration_sec'),
  /** 'completed' | 'no_answer' | 'busy' | 'failed' | 'transferred'. */
  outcome:     varchar('outcome', { length: 16 }),
  transferredTo: varchar('transferred_to', { length: 64 }),
  recordingArtifactId: uuid('recording_artifact_id'),
  costCents:   numeric('cost_cents', { precision: 12, scale: 4 }),
  createdAt:   timestamp('created_at').notNull().defaultNow(),
}, (t) => [
  index('idx_ai_voice_agent_calls_tenant').on(t.tenantId, t.startedAt),
]);

/** A competitor the platform's own agents track. */
export const aiCompetitors = pgTable('ai_competitors', {
  id:          serial('id').primaryKey(),
  tenantId:    integer('tenant_id').notNull(),
  name:        varchar('name', { length: 200 }).notNull(),
  website:     varchar('website', { length: 255 }),
  category:    varchar('category', { length: 96 }),
  positioning: text('positioning'),
  strengths:   jsonb('strengths'),
  weaknesses:  jsonb('weaknesses'),
  pricingSummary: text('pricing_summary'),
  lastReviewedAt: timestamp('last_reviewed_at'),
  watchEnabled: boolean('watch_enabled').notNull().default(true),
  createdAt:   timestamp('created_at').notNull().defaultNow(),
  updatedAt:   timestamp('updated_at').notNull().defaultNow(),
}, (t) => [
  uniqueIndex('uq_ai_competitors_name').on(t.tenantId, t.name),
]);

/** One action a workflow node performs. The workflow's EXECUTION is a `runs`
 *  tree; this is the authored definition of what the node does, which is edited
 *  and versioned rather than emitted. */
export const workflowActions = pgTable('workflow_actions', {
  id:           serial('id').primaryKey(),
  tenantId:     integer('tenant_id').notNull(),
  workflowRef:  varchar('workflow_ref', { length: 64 }).notNull(),
  nodeId:       varchar('node_id', { length: 96 }).notNull(),
  /** Mirrors WorkflowNodeKind — trigger | agent | llm | mcp | connector | memory
   *  | knowledge | train | transform | filter | branch | output. */
  kind:         varchar('kind', { length: 32 }).notNull(),
  label:        varchar('label', { length: 200 }),
  config:       jsonb('config'),
  /** Set for a `connector` node: the manifest action it invokes on a
   *  `connections` row, which is what stops a vendor needing DDL (0410). */
  connectionId: integer('connection_id'),
  actionKey:    varchar('action_key', { length: 96 }),
  position:     integer('position').notNull().default(0),
  enabled:      boolean('enabled').notNull().default(true),
  createdAt:    timestamp('created_at').notNull().defaultNow(),
  updatedAt:    timestamp('updated_at').notNull().defaultNow(),
}, (t) => [
  uniqueIndex('uq_workflow_actions_node').on(t.tenantId, t.workflowRef, t.nodeId),
]);


/**
 * The run-context CONTINUITY store (0952) — what a run has already been TOLD.
 *
 * One row per (scope, subject): the current belief a run holds about one context block
 * (its PRD, its governance, its strategy…). `application/runtime/runContextService.ts`
 * wraps it as an Evermind `CognitionFactStore`, so `EvermindCognition.commit()` decides
 * augment / confirm / supersede / reject against it and every surface — cloud, on-prem,
 * VS Code — is handed the DELTA rather than the whole blob on every turn.
 *
 * `scope` is the continuity key (`task:<id>` for a cloud re-run, `session:<key>` on-prem,
 * `chat:<id>` in VS Code); `subject_key` is the canonical Evermind key. Uniqueness on
 * (tenant_id, scope, subject_key) is what makes a write REPLACE rather than accumulate —
 * the single-incumbent guarantee, enforced by the database rather than by convention.
 */
// LIVES ON THE OPERATIONAL ENDPOINT (transactional-migrations/0013), resolved through
// `runTelemetryDatabase()` — agent-run telemetry is grouped with the usage ledger by
// when it is written. References to core entities are plain ids, not foreign keys.
export const runContextState = pgTable('run_context_state', {
  id:         bigserial('id', { mode: 'number' }).primaryKey(),
  tenantId:   integer('tenant_id').notNull(),
  scope:      varchar('scope', { length: 160 }).notNull(),
  subjectKey: varchar('subject_key', { length: 512 }).notNull(),
  /** The belief itself — the block body, with the reconciler's provenance header. */
  content:    text('content').notNull(),
  importance: real('importance').notNull().default(0.6),
  createdAt:  timestamp('created_at').notNull().defaultNow(),
  updatedAt:  timestamp('updated_at').notNull().defaultNow(),
}, (t) => [
  uniqueIndex('uq_run_context_state_subject').on(t.tenantId, t.scope, t.subjectKey),
  index('idx_run_context_state_scope').on(t.tenantId, t.scope, t.updatedAt),
]);

/**
 * preview_sessions (0949) — the LEASE behind one live container preview.
 *
 * The preview transport (signed token → `preview.builderforce.ai/<tok>/*` → the run's
 * AgentContainerDO → its dev server) has no concept of cost. This row is that concept:
 * a container instance held open for an editor tab, countable per tenant and globally,
 * with a MEASURED `lastSeenAt` so "nobody is watching this any more" is a fact rather
 * than a timeout guess.
 *
 * Read by `application/runtime/previewSessions.ts` — the ONE place the instance budget,
 * the per-tenant concurrency cap and the idle-eviction policy are decided.
 */
export const previewSessions = pgTable('preview_sessions', {
  id:          uuid('id').primaryKey().defaultRandom(),
  tenantId:    integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  segmentId:   uuid('segment_id').references(() => segments.id, { onDelete: 'cascade' }),
  executionId: integer('execution_id').notNull().references(() => executions.id, { onDelete: 'cascade' }),
  /** Denormalised so "the live preview for THIS project" is one indexed read — the
   *  Mobile panel mints by project and has no execution id to offer. */
  projectId:   bigint('project_id', { mode: 'number' }).references(() => projects.id, { onDelete: 'cascade' }),
  /** The port the dev server was told to bind inside the container. */
  port:        integer('port').notNull(),
  /** starting | live | failed | idle_evicted | stopped — see PreviewSessionStatus. */
  status:      varchar('status', { length: 16 }).notNull().default('starting'),
  /** Health-check / failure detail, so "no preview" can say WHY. */
  detail:      text('detail'),
  startedAt:   timestamp('started_at').notNull().defaultNow(),
  /** Last real preview request served through the ingress; idle eviction reads this. */
  lastSeenAt:  timestamp('last_seen_at').notNull().defaultNow(),
  stoppedAt:   timestamp('stopped_at'),
  createdAt:   timestamp('created_at').notNull().defaultNow(),
  updatedAt:   timestamp('updated_at').notNull().defaultNow(),
}, (t) => [
  uniqueIndex('uq_preview_sessions_execution').on(t.executionId),
  index('idx_preview_sessions_tenant_status').on(t.tenantId, t.status, t.lastSeenAt),
  index('idx_preview_sessions_status_seen').on(t.status, t.lastSeenAt),
  index('idx_preview_sessions_project').on(t.tenantId, t.projectId, t.status),
]);


// ---------------------------------------------------------------------------
// Moved here from `identity.ts` (PRD 20 §3). Each of these hangs off an AGENTS
// aggregate — an agent host, an import run, a marketplace persona — and was only
// in Identity because it also names a user. A membership of somebody else's
// aggregate belongs to that aggregate's domain; keeping it in Identity made the
// module every other domain depends on depend back on three of them.
// ---------------------------------------------------------------------------

export const chatSessions = pgTable('chat_sessions', {
  id:         serial('id').primaryKey(),
  tenantId:   integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  segmentId: uuid('segment_id').references(() => segments.id, { onDelete: 'cascade' }),  // DB NOT NULL via trigger (0056); optional in TS so single-mode writes need no change
  agentHostId:     integer('agent_host_id').notNull().references(() => agentHosts.id, { onDelete: 'cascade' }),
  sessionKey: varchar('session_key', { length: 255 }).notNull(),
  projectId:  bigint('project_id', { mode: 'number' }).references(() => projects.id, { onDelete: 'set null' }),
  startedAt:  timestamp('started_at').notNull().defaultNow(),
  endedAt:    timestamp('ended_at'),
  msgCount:   integer('msg_count').notNull().default(0),
  lastMsgAt:  timestamp('last_msg_at'),
  /** Archive (PRD 47 §3.3). NULL = active. */
  archivedAt: timestamp('archived_at'),
});


export const importStagedUsers = pgTable('import_staged_users', {
  id:           uuid('id').primaryKey().defaultRandom(),
  runId:        uuid('run_id').notNull().references(() => importRuns.id, { onDelete: 'cascade' }),
  tenantId:     integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  externalId:   varchar('external_id', { length: 255 }).notNull(),
  displayName:  varchar('display_name', { length: 255 }),
  email:        varchar('email', { length: 320 }),
  /** 'invite' (send workspace invite) | 'map' (link targetUserId) | 'skip'. */
  action:       varchar('action', { length: 8 }).notNull().default('invite'),
  targetUserId: varchar('target_user_id', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
  createdAt:    timestamp('created_at').notNull().defaultNow(),
});


/**
 * The FIXED agent benchmark (migration 1136).
 *
 * `semanticEval`, `driftMonitor` and the variant promotion gate all score whatever
 * traffic arrived, so "did agent quality improve" has never had an answer that was
 * not confounded by which tickets came in. A case is a stable prompt plus what a
 * good answer must contain; changing one resets its series, which is the point.
 *
 * Named `agent_benchmark_*` because `industry_benchmarks` / `tenant_benchmark_profiles`
 * already mean "how do we compare to our industry" — one word doing two jobs in a
 * schema is how a dashboard plots the wrong number.
 */
export const agentBenchmarkCases = pgTable('agent_benchmark_cases', {
  id:           uuid('id').primaryKey().defaultRandom(),
  tenantId:     integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  /** Narrower scope when the case is about one codebase; null = workspace-wide. */
  projectId:    bigint('project_id', { mode: 'number' }),
  slug:         varchar('slug', { length: 255 }).notNull(),
  name:         varchar('name', { length: 255 }).notNull(),
  prompt:       text('prompt').notNull(),
  /** JSON string[] of substrings a good answer must contain. */
  expectations: text('expectations').notNull().default('[]'),
  category:     varchar('category', { length: 64 }).notNull().default('general'),
  enabled:      boolean('enabled').notNull().default(true),
  createdAt:    timestamp('created_at').notNull().defaultNow(),
  updatedAt:    timestamp('updated_at').notNull().defaultNow(),
}, (t) => [
  uniqueIndex('uq_agent_benchmark_cases_slug').on(t.tenantId, t.slug),
]);

/** One scored attempt at one case. The regression series IS these rows over time. */
export const agentBenchmarkResults = pgTable('agent_benchmark_results', {
  id:            uuid('id').primaryKey().defaultRandom(),
  tenantId:      integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  caseId:        uuid('case_id').notNull().references(() => agentBenchmarkCases.id, { onDelete: 'cascade' }),
  cloudAgentRef: varchar('cloud_agent_ref', { length: 255 }),
  model:         varchar('model', { length: 255 }),
  /** No FK: crosses a domain boundary, and a deleted run must not erase the series. */
  executionId:   integer('execution_id'),
  score:         real('score').notNull(),
  /** Fraction of the case's expectations present — kept apart from `score` so a
   *  rubric miss and a quality drop are told apart. */
  coverage:      real('coverage').notNull().default(0),
  passed:        boolean('passed').notNull().default(false),
  answer:        text('answer'),
  durationMs:    integer('duration_ms'),
  createdAt:     timestamp('created_at').notNull().defaultNow(),
}, (t) => [
  index('agent_benchmark_results_series_idx').on(t.tenantId, t.caseId, t.createdAt),
  index('agent_benchmark_results_agent_idx').on(t.tenantId, t.cloudAgentRef, t.createdAt),
]);

// ---------------------------------------------------------------------------
// llm_batch_jobs — the deferred LLM work queue (PRD D6, provider batch APIs).
// LIVES ON THE OPERATIONAL ENDPOINT beside `llm_usage_log` (transactional-migrations/0020,
// mirrored on core by migrations/1255 for the unsplit fallback). Resolved through
// `usageDatabaseOf()`. Core entities are plain ids. `request` is cleared once a job
// settles, so a finished row keeps provenance and none of the prompt text.
// ---------------------------------------------------------------------------
export const llmBatchJobs = pgTable('llm_batch_jobs', {
  id:               serial('id').primaryKey(),
  tenantId:         integer('tenant_id').notNull(),
  projectId:        bigint('project_id', { mode: 'number' }),
  taskId:           integer('task_id'),
  /** The ledger `use_case` the settled usage row is written under. */
  useCase:          varchar('use_case', { length: 64 }).notNull(),
  /** Which registered completion handler settles the result (`BatchCallbackKind`). */
  callbackKind:     varchar('callback_kind', { length: 48 }).notNull(),
  /** What that handler needs to do the synchronous caller's write (ids, never secrets). */
  callbackPayload:  jsonb('callback_payload').$type<Record<string, unknown>>().notNull().default({}),
  /** `anthropic` | `openai` — the provider whose batch API carries the job. */
  vendor:           varchar('vendor', { length: 32 }).notNull(),
  model:            varchar('model', { length: 200 }).notNull(),
  /** `byo` (the tenant's own api key) | `platform` (the operator key). Resolved to a
   *  credential at submit time — no secret is ever stored here. */
  funding:          varchar('funding', { length: 16 }).notNull(),
  /** The vendor-neutral request (`DeferredLlmRequest`); `{}` once settled. */
  request:          jsonb('request').$type<Record<string, unknown>>().notNull().default({}),
  /** queued → submitting → submitted → completed | failed; `running_sync` while a
   *  synchronous fallback holds it. */
  status:           varchar('status', { length: 16 }).notNull().default('queued'),
  providerBatchId:  varchar('provider_batch_id', { length: 128 }),
  attempts:         integer('attempts').notNull().default(0),
  /** Why the job ran synchronously instead (`sla_expired`, `submit_failed`, …). */
  fallbackReason:   varchar('fallback_reason', { length: 64 }),
  lastError:        text('last_error'),
  createdAt:        timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  submittedAt:      timestamp('submitted_at', { withTimezone: true }),
  completedAt:      timestamp('completed_at', { withTimezone: true }),
  updatedAt:        timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('idx_llm_batch_jobs_open').on(t.status, t.createdAt),
  index('idx_llm_batch_jobs_provider_batch').on(t.providerBatchId),
  index('idx_llm_batch_jobs_tenant').on(t.tenantId, t.createdAt),
]);

/**
 * The durable queue of deferred one-shot dispatches (migration 1333): CI auto-fix, incident
 * triage, security audit and validation review runs that admission deferred. One PENDING row per
 * tenant + ticket + kind; the `deferred-dispatch` sweep claims, retries and settles them.
 */
export const deferredDispatches = pgTable('deferred_dispatches', {
  id:            bigserial('id', { mode: 'number' }).primaryKey(),
  tenantId:      integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  taskId:        integer('task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  /** The dispatcher: `ci_autofix` | `incident` | `security` | `validation`. */
  kind:          text('kind').notNull(),
  /** `{ dispatchPayload, meta }` - the dispatch params and what the kind's after-start bookkeeping needs. */
  payload:       jsonb('payload').$type<{ dispatchPayload: string | null; meta: Record<string, unknown> }>().notNull(),
  submittedBy:   text('submitted_by'),
  agentHostId:   text('agent_host_id'),
  attempts:      integer('attempts').notNull().default(0),
  nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull().defaultNow(),
  /** A lease: a claim older than the sweep's lease is retakeable. */
  claimedAt:     timestamp('claimed_at', { withTimezone: true }),
  /** `pending` | `done` | `abandoned`. */
  state:         text('state').notNull().default('pending'),
  lastError:     text('last_error'),
  createdAt:     timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:     timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('uq_deferred_dispatches_pending').on(t.tenantId, t.taskId, t.kind).where(sql`state = 'pending'`),
  index('idx_deferred_dispatches_due').on(t.nextAttemptAt).where(sql`state = 'pending'`),
  index('idx_deferred_dispatches_settled').on(t.updatedAt).where(sql`state IN ('done', 'abandoned')`),
  index('idx_deferred_dispatches_task').on(t.taskId),
]);

// ═══ cross-host workforce state (1410) ═══
/** One workforce's latest checkpoint per (tenant, application, environment). `generation` is the optimistic-lock token:
 *  a save names the generation it last saw and loses (409) when another host moved it on (the one-owner rule). */
export const workforceCheckpoints = pgTable('workforce_checkpoints', {
  tenantId:          integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  applicationId:     varchar('application_id', { length: 200 }).notNull(),
  environment:       varchar('environment', { length: 64 }).notNull(),
  generation:        bigint('generation', { mode: 'number' }).notNull(),
  snapshotVersion:   integer('snapshot_version').notNull(),
  snapshot:          jsonb('snapshot').$type<Record<string, unknown>>().notNull(),
  policyFingerprint: varchar('policy_fingerprint', { length: 128 }).notNull().default(''),
  /** The CLAIM token of the start that holds the checkpoint (`<stable host id>/<per-start id>`): last starter wins. */
  ownerHost:         varchar('owner_host', { length: 128 }).notNull(),
  /** The nonce of the last successful save (1413): how a host recognises its own save whose answer was lost. */
  lastSaveId:        varchar('last_save_id', { length: 64 }).notNull().default(''),
  savedAt:           timestamp('saved_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.applicationId, t.environment] }),
]);

/** The durable cross-host agent inbox: an append-only log per (tenant, application, environment); `delivery_id` makes a
 *  post idempotent (one logical message however many hosts relay it). */
export const workforceInbox = pgTable('workforce_inbox', {
  seq:           bigserial('seq', { mode: 'number' }).primaryKey(),
  tenantId:      integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  applicationId: varchar('application_id', { length: 200 }).notNull(),
  environment:   varchar('environment', { length: 64 }).notNull(),
  deliveryId:    varchar('delivery_id', { length: 128 }).notNull(),
  fromAgent:     varchar('from_agent', { length: 64 }).notNull(),
  event:         varchar('event', { length: 128 }).notNull(),
  summary:       text('summary').notNull(),
  payload:       jsonb('payload'),
  fromRunId:     varchar('from_run_id', { length: 128 }),
  originHost:    varchar('origin_host', { length: 128 }).notNull(),
  createdAt:     timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('uq_workforce_inbox_delivery').on(t.tenantId, t.applicationId, t.environment, t.deliveryId),
  index('idx_workforce_inbox_scan').on(t.tenantId, t.applicationId, t.environment, t.seq),
]);

/** How far one agent has consumed its inbox; monotonic (never moves backwards). */
export const workforceInboxCursors = pgTable('workforce_inbox_cursors', {
  tenantId:      integer('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  applicationId: varchar('application_id', { length: 200 }).notNull(),
  environment:   varchar('environment', { length: 64 }).notNull(),
  agentId:       varchar('agent_id', { length: 64 }).notNull(),
  seq:           bigint('seq', { mode: 'number' }).notNull(),
  updatedAt:     timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.tenantId, t.applicationId, t.environment, t.agentId] }),
]);
