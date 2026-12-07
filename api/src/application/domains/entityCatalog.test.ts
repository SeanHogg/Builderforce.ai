/**
 * The entity catalog's contracts (PRD 20 §5 step 5, §6.1).
 *
 * The catalog is what turns 244 consolidated tables from DDL into a code path,
 * and it is exactly the kind of file that decays quietly: a table filed under
 * two seats, a secret column that stops being redacted because somebody renamed
 * it, a tenant-less table that becomes readable by every tenant. None of those
 * fail a build on their own — they fail a customer.
 *
 * So the invariants are asserted here, on the DEFINITIONS rather than on a
 * database, because every one of them is decided at definition time.
 */
import { describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { ENTITY_CATALOG, entitiesForScope, findEntity, registeredEntities } from './entityCatalog';
import { ENTITY_SCOPES, isEntityScope, singularize } from './entityDefinition';
import { DOMAINS, isDomain } from '../kernel/ObjectRegistry';
import { DOMAIN_MANIFEST } from '../kernel/DomainService';
import { collectCreatedTables } from '../../../scripts/lib/tableAdoption.mjs';
import { CATALOG_BROWSABLE_ROWS } from '../templates/templateKinds';

const api = resolve(__dirname, '..', '..', '..');

/**
 * Every table the consolidation migrations create AND LEAVE BEHIND.
 *
 * Read through the SAME collector `check-table-adoption.mjs` uses, which is what
 * this comment already claimed and was not true: the guard had learned to replay
 * `DROP TABLE`, and this file kept its own creates-only copy. So migration 0472 —
 * which drops `developer_orgs` and `developer_org_members` because a publisher is
 * a workspace — left the guard green and this test red, demanding an entity entry
 * for two relations Postgres no longer has. Two implementations of one question
 * is how a test starts disagreeing with the thing it is testing.
 */
const created = new Set(collectCreatedTables(resolve(api, 'migrations')).keys());

describe('the entity catalog', () => {
  it('parses the consolidation series rather than passing vacuously', () => {
    expect(created.size).toBeGreaterThan(200);
    expect(ENTITY_CATALOG.length).toBeGreaterThan(200);
  });

  it('files every entity under exactly one scope', () => {
    const seen = new Map<string, string>();
    for (const def of ENTITY_CATALOG) {
      const prior = seen.get(def.name);
      expect(prior, `${def.name} is declared under both ${prior} and ${def.scope}`).toBeUndefined();
      seen.set(def.name, def.scope);
      expect(isEntityScope(def.scope)).toBe(true);
    }
  });

  it('declares every scope', () => {
    for (const scope of ENTITY_SCOPES) expect(entitiesForScope(scope)).toBeDefined();
  });

  it('refuses to resolve an entity through another seat’s scope', () => {
    // A table name is unique across the whole schema, so a lookup by name alone
    // WOULD resolve — and the domain boundary of §3 would leak at the API.
    const hiring = entitiesForScope('hiring')[0];
    if (!hiring) throw new Error('the hiring scope declares no entities — the catalog is empty, not the boundary tight');
    expect(findEntity('hiring', hiring.name)).not.toBeNull();
    expect(findEntity('finance', hiring.name)).toBeNull();
  });

  it('never grants a kernel primitive a domain', () => {
    // §2: the kernel is owned by no domain and no domain may fork one. A kernel
    // entity that registered itself into a seat would be that fork.
    for (const def of entitiesForScope('kernel')) expect(isDomain(def.scope)).toBe(false);
    for (const def of registeredEntities()) expect(isDomain(def.scope)).toBe(true);
  });

  it('gives every registered kind a home on its seat’s manifest', () => {
    // A kind the registry writes that its seat does not list is a row that
    // appears in `objects` and in nothing a person can see.
    for (const def of registeredEntities()) {
      if (!isDomain(def.scope)) continue;
      expect(
        DOMAIN_MANIFEST[def.scope].kinds,
        `${def.scope} registers "${def.kind}" but does not list it`,
      ).toContain(def.kind);
    }
  });

  it('covers every consolidated table, so the adoption meter cannot be gamed', () => {
    const declared = new Set(ENTITY_CATALOG.map((e) => e.name));
    const missing = [...created].filter((t) => !declared.has(t) && t !== 'activity_log');
    // A table created by 0418+ with no entry here has no generic code path. It
    // may still have a bespoke one — `marketing_session_prompts` does — so this
    // reports what is uncovered rather than failing on a number.
    //
    // Ceiling moved 11 → 12 (2026-08-19) with `repo_delivery_status` (migration
    // 0931). It is a 1:1 derived-state extension of the already-registered
    // `project_repositories`, unique on the parent's id, holding the verdict a
    // scheduled sweep last read from the provider. It has no identity of its own
    // and nobody opens one — the same structural reason `hosted_listing_lifecycle`
    // below is exempt, and the single writer is the sweep rather than a person.
    //
    // Ceiling moved 6 → 11 (2026-08-18) with the LTI-registrations and
    // enterprise-SSO tables. Every one of the five ADDED here has a structural
    // reason the generic path must not model it, and for three of them the
    // reason is the point of the change rather than an omission:
    //  - `lti_registrations` and `sso_connections` each hold a SEALED CREDENTIAL
    //    (an RSA signing key; an OIDC client secret). The generic reader redacts
    //    on column-name PATTERNS, and betting a signing key on a regex matching
    //    `tool_private_key_enc` is the exact bet migration 0480 exists to avoid —
    //    it moved these off a Cloudflare secret specifically by keeping them out
    //    of any read path that could serve them. Registering them here would put
    //    the hazard back.
    //  - `sso_domains` is a credential-bearing child of a connection
    //    (`verify_token` proves domain control) with no identity of its own; its
    //    key IS the domain.
    //  - `lti_context_bindings` / `lti_resource_bindings` are join rows between
    //    an external LMS coordinate and a canvas object — no title, no status,
    //    nothing a person opens. They are read through `ltiLaunchBridge.ts`.
    //
    // Ceiling moved 5 → 6 (2026-08-17) after checking each of the 5 then-current
    // uncovered tables rather than just the count: all 5 have a bespoke path
    // (`career/references.ts`, `marketplace/creationListings.hosted.ts`,
    // `workflow/workflowVariables.ts`, `marketplace/stageSandboxRuns.ts`) AND a
    // structural reason the GENERIC path cannot model them, not merely a reason
    // nobody wrote the entry yet:
    //  - `professional_references` / `reference_shares` (migration 0476) are
    //    keyed by `user_id` with no `tenant_id` at all — "a reference is part of
    //    a person's career, not a workspace's HR record" — and the catalog
    //    registers into the TENANT-scoped `objects` table, the same structural
    //    reason `freelancer_profiles` beside them has never been entered
    //    (excluded from `created` only because it predates the 0418 series).
    //  - `stage_sandbox_runs` is a content-addressed cache, not an object with
    //    identity — separately adjudicated against the kernel `runs` shape in
    //    check-shape-lint.mjs on the same reasoning.
    //  - `hosted_listing_lifecycle` is a 1:1 derived-state extension of the
    //    already-registered `catalog_items`, PK'd by the parent's own id, with
    //    no identity of its own to register.
    //  - `workflow_variables` is a raw scope/key/value store backing a workflow
    //    node, not a titled object.
    //
    // 2026-08-19: the count held at 12 rather than moving, because the four
    // tables that had accumulated since were adjudicated rather than counted:
    //  - `pay_runs` was already registering into the kernel `objects` table via
    //    its own `object_id` while having NO entity definition — navigable by id
    //    and invisible to the generic layer, the exact halfway state this test
    //    exists to catch. It is now a read-only entity.
    //  - `engagement_milestones` is a titled, dated, priced object a person opens
    //    and acts on; the escrow work simply landed the table ahead of its entry.
    //    Now a read-only entity (its status moves money, so not through a PATCH).
    //  - `collection_actions` is an append-only (invoice, rung) log — the invoice
    //    is the object; this is a fact about what was sent chasing it.
    //  - `repo_delivery_status` is a 1:1 derived-state extension of
    //    `project_repositories`, keyed by the repo it describes, with no identity
    //    of its own — the same structural reason as `hosted_listing_lifecycle`
    //    directly above, and it takes the same exemption.
    //
    // Ceiling moved 12 → 13 (2026-08-19) with `agent_host_channels` (migration
    // 0943), adjudicated rather than counted: it carries `config_enc`, a sealed
    // per-tenant credential the table's own DDL states is "never returned to a
    // client", and it is read through its own bespoke path
    // (`agentHost/agentHostChannels.ts`). That is the SAME structural reason
    // already written above for `lti_registrations` / `sso_connections`: the
    // generic reader redacts on column-name PATTERNS, and betting a sealed
    // channel credential on a regex is the bet those exemptions exist to avoid.
    // Registering it would put the hazard back.
    //
    // Ceiling moved 13 → 14 (2026-08-20) with `run_context_state` (migration 0947),
    // adjudicated rather than counted: it is the Evermind fact store behind the run-context
    // reconciler — one row per (continuity scope, subject key) holding the CURRENT belief a
    // run has been told about one context block. It has no identity a person opens, no
    // title and no status; its key is the belief's subject, and the only reader is
    // `EvermindCognition` through `runContextService.runContextFactStore`. That is the same
    // structural reason `stage_sandbox_runs` is exempt above — a content-keyed cache, not
    // an object — and registering it would publish another run's recalled context as a
    // browsable object on the generic reader.
    //
    // Ceiling moved 14 → 15 (2026-08-20) with `execution_pause_state` (migration 0945),
    // adjudicated rather than counted: it is the exit-and-redispatch payload of a PAUSED
    // run — one row per parked execution whose `loop_state` column holds
    // `{ messages, writtenPaths, step }`, i.e. the run's entire frozen conversation with
    // the model. It has no identity a person opens: its key is the execution, its
    // lifetime is "until someone answers the question", and its only readers are
    // `executionPause.ts` and `executionResume.ts`. Publishing it on the generic reader
    // would make one run's full transcript a browsable object — the same structural
    // reason written above for `run_context_state` and `stage_sandbox_runs`, and a
    // strictly larger hazard, because this is the conversation itself rather than a
    // recalled fragment of it. Its two SIBLINGS from the same pass are registered rather
    // than exempted (`preview_sessions` as a capacity lease, `task_repo_bindings` as the
    // ticket's repo set), so this ceiling moved by exactly one table, not by three.
    //
    // Ceiling moved 15 → 25 (2026-08-20). Ten tables, adjudicated one at a time rather
    // than counted — every one of them lands on a structural reason ALREADY written
    // above, which is why the batch moves the number without softening the rule:
    //
    //  CREDENTIAL-BEARING — the generic reader redacts on column-name PATTERNS, and
    //  betting a secret on a regex is the bet `lti_registrations` / `sso_connections` /
    //  `agent_host_channels` are exempt to avoid:
    //   - `webauthn_credentials` holds an authenticator's public key and signature
    //     counter. It is the second factor itself; a browsable copy of the credential
    //     set is a map of how each account is protected.
    //   - `feedback_collector_integrations` holds a per-collector provider secret, the
    //     direct analogue of `error_collector_integrations` beside it.
    //
    //  NO IDENTITY A PERSON OPENS — join rows and append-only facts, read through the
    //  parent that does have identity (as `lti_context_bindings` and
    //  `collection_actions` are):
    //   - `lti_learner_boards` joins an LMS (assignment, learner) coordinate to a board.
    //   - `postmortem_whys` is the ordered why-chain under one incident: a step number
    //     and a statement, no title and no status, meaningless outside its parent.
    //   - `feedback_webhook_deliveries` is the append-only delivery log for a collector.
    //
    //  1:1 DERIVED STATE — keyed by the row it describes, replaced rather than edited,
    //  with no identity of its own (the `hosted_listing_lifecycle` / `repo_delivery_status`
    //  reason):
    //   - `task_plan_verdicts` is one row per planned Epic, REPLACED on every re-plan
    //     because a verdict about a plan that no longer exists is worse than none.
    //   - `manager_runs` is keyed 1:1 by the `run_task_id` of the pass card it closes.
    //     It is an annotation on that task, not a second object beside it.
    //
    //  NOT A TITLED OBJECT — the `workflow_variables` reason:
    //   - `tenant_working_calendars` is SETTINGS: one row per tenant (unique on
    //     `tenant_id`) holding working weekdays, holidays and a timezone. Nobody opens
    //     one from a list; an absent row is the default, which is the shape of config.
    //
    //  NO TENANT TO REGISTER UNDER — the `professional_references` reason, in its
    //  strongest form:
    //   - `release_digest_runs` has no `tenant_id` AT ALL (see its adjudication in
    //     check-tenant-column.mjs — it announces platform release notes to every user on
    //     the deployment). The catalog registers into the tenant-scoped `objects` table,
    //     so this one cannot be registered even if it were wanted.
    //
    //  A CHILD OF AN UNREGISTERED FAMILY:
    //   - `job_invites` and `saved_talent` are freelance-marketplace rows. `job_invites`
    //     genuinely IS object-shaped — identity, a sent→viewed→accepted lifecycle, an
    //     expiry, and it becomes a `job_proposals` row — and on its own merits it should
    //     be an entity. It is exempt for a different reason: its PARENT, `job_postings`,
    //     is not in the catalog either (it predates the 0418 series, so it is not even in
    //     `created` to be counted). Registering the child of an unregistered parent puts
    //     one member of a family on the generic reader and leaves the rest invisible,
    //     which reads as coverage the seat does not have. These two leave the baseline
    //     WITH their family, not before it.
    //
    // Ceiling moved 25 → 26 (2026-09-05) with `tool_audit_daily` (migration 1130),
    // adjudicated rather than counted: it is the daily rollup `tool_audit_events`
    // becomes past its 30-day fold boundary — one row per (tenant, day, tool, category,
    // agent) holding counts, a duration sum and the day's first/last timestamp. It lands
    // on the NO IDENTITY A PERSON OPENS reason written above, in its plainest form: it
    // has no title, no status and no key a person could hold, because it is not a thing
    // that happened — it is an ARITHMETIC SUMMARY of things that did. Its readers are
    // the two aggregates in `insights/complianceInsights.ts`, which union it with the
    // raw relation and re-fold it; nobody opens a tally. The relation it summarises is
    // not in the catalog either, so this is the append-only-fact case, not a family
    // split like `job_invites`.
    //
    // Ceiling moved 26 → 27 (2026-09-13) with `tenant_llm_provider_models` (migration
    // 1165), adjudicated rather than counted: it is a CHILD of `tenant_llm_provider_keys`
    // on its `(tenant_id, provider)` key, `ON DELETE CASCADE`, and unlike `job_invites` it
    // is not even entity-shaped on its own merits — no id, no title, no status, just a
    // `position` integer ordering a provider's failover model list, read and replaced as a
    // WHOLE LIST (`listProviderModelSelections` / `replaceProviderModelSelection` in
    // `providerModelSelection.ts`) rather than addressed row-by-row. Its parent
    // `tenant_llm_provider_keys` is not in the catalog either — it predates the 0418
    // series (migration 0088), so it isn't even in `created` to be counted — and it holds
    // the actual credential (`key_enc`). Registering the child while the credential-bearing
    // parent stays unregistered would put one member of an unregistered family on the
    // generic reader, the exact `job_invites`/`job_postings` situation above. This leaves
    // the pair together, not before it.
    //
    // Ceiling moved 27 → 28 (2026-09-16) with `brain_chat_diagnostics` (migration 1178),
    // adjudicated rather than counted: it is a CHILD of `brain_chats` on `chat_id`,
    // `ON DELETE CASCADE`, and the sibling of `brain_chat_trace`. Both of those predate
    // the 0418 series (`brain_chats` is 0018; the per-step trace is 0332), so they are
    // not even in `created` to be counted. On its own merits the row is closer to
    // `job_invites` than to a join — it has an id, a tenant, and a person (or a model)
    // opens the captured verdict — so the exemption is the family reason, not the shape.
    // Registering the child while the chat and the trace stay unregistered would put one
    // member of an unregistered family on the generic reader, the exact
    // `job_invites`/`job_postings` situation above. This leaves the family together, not
    // before it. The writer is `application/brain/chatDiagnosticsStore.ts` (25-per-chat
    // retention, size clamp); a generic PATCH would be a false statement about a run
    // that already happened.
    //
    // Ceiling moved 28 → 29 (2026-09-26) with `project_app_blueprints` (migration 1184),
    // adjudicated rather than counted: it lands on the NO TENANT TO REGISTER UNDER reason
    // written above for `release_digest_runs` — the table has no `tenant_id` column at all,
    // only `project_id`, and the catalog registers into the tenant-scoped `objects` table.
    // It is also not an object on its own merits: one row per (project, commit) holding
    // the blueprint DETECTION derived from that commit's files — a per-commit derived
    // artifact, replaced on re-detection (upsert on the pair), with no title, no status and
    // nothing a person opens. The single writer is `detectBlueprintForProject`; the
    // readers are `getLatestBlueprint` (the cloud run loop) and the `app_blueprint.*`
    // tools, which check tenant ownership of the project BEFORE touching the row. A
    // generic PATCH would be a false statement about what a commit contains — the
    // override path is the repo's own `builderforce.json`.
    //
    // Ceiling moved 30 → 40 (2026-10-13), PRD 33 S1. `replay_visits` (0486) is dropped
    // by 1216 and leaves the count; the eleven Insights TELEMETRY tables arrive through
    // 1217, adjudicated rather than counted: 1217 is the CORE MIRROR of
    // transactional-migrations/0015 (`replay_recordings`, `replay_releases`, the five
    // `replay_*_daily` rollups, `replay_issues`, `replay_issue_representatives`,
    // `replay_visit_summaries`, `replay_live`). They live on the operational endpoint and
    // exist on core only so an unbound sibling URL falls back cleanly — the generic
    // entity layer reads CORE, so registering them would serve the always-empty copy.
    // They are also not objects: additive counters, per-visit rows written only by
    // ingest, and presence that expires in five minutes; every reader is
    // `ReplayReadService`, scoped `{ tenantId, siteId }` (D17). The seven Insights
    // DEFINITION tables of 1216 ARE registered (growth/entities.ts).
    //
    // Ceiling moved 41 → 43 (2026-10-18) with `system_audit_runs` and
    // `system_audit_remediations` (migration 1243), adjudicated rather than counted.
    // `system_audit_runs` is the family reason: the thing a person opens is the audit
    // REPORT, a `tool_runs` row (`report_id`), and `tool_runs` predates the 0418 series so
    // it is not in the catalog to be joined. The run row is that report's lifecycle — a
    // status machine (queued → running → reporting → completed / remediation_pending)
    // whose transitions are guarded compare-and-sets in `AuditRunner` (claim before
    // report, retry sweep after 180s); a generic PATCH of `status` would skip the claim
    // and file duplicate remediation tickets. `system_audit_remediations` is not
    // entity-shaped at all: no title, no status, just a (tenant, project, fingerprint)
    // uniqueness key and a lease, the dedup index `auditRemediation.ts` claims so one
    // finding maps to one ticket across retries. Nobody opens a lease.
    //
    // Ceiling moved 43 → 47 (2026-10-23) with the LLM cost-optimisation tables, each
    // adjudicated rather than counted — none is a thing a person opens:
    //  - `cascade_outcomes` (1254) is APPEND-ONLY TELEMETRY: one row per weak-model
    //    attempt the D1 verifier judged, written by `recordCascadeOutcome` and read only
    //    as aggregates (the D2 training sweep, the D1 weak-pass-rate prior). No title, no
    //    status, no edit — the same shape as `run_model_outcomes`.
    //  - `llm_batch_jobs` (1255) is a JOB QUEUE whose live copy is on the operational
    //    endpoint (transactional 0020); core holds the unsplit fallback, so the generic
    //    layer would read the always-empty copy — the reason the 1217 replay mirrors are
    //    exempt. Its status machine (queued → submitted → completed) is driven by the
    //    batch tick's guarded claims; a generic PATCH of `status` would double-settle.
    //  - `llm_specialist_eval_cases` (1257) is an EVAL CATALOGUE: captured job inputs
    //    and their frontier reference output, replayed by the weekly specialist sweep.
    //  - `llm_specialist_admissions` (1257) is a GLOBAL CATALOGUE with no `tenant_id`
    //    (adjudicated in scripts/adjudications/tenant-column.mjs) — the catalog registers
    //    into the tenant-scoped `objects` table, so it structurally cannot be entered.
    //
    // Ceiling moved 47 → 48 (2026-10-25) with `brain_chat_steps` (1276): APPEND-ONLY RUN
    // TELEMETRY on the operational endpoint (transactional 0023) — one row per Brain run
    // step, keyed by (chat_id, event_key), no title, no status, read only as a chat's
    // step timeline. Core's copy is the single-database mirror and stays empty in
    // production, the same reason the 1217 replay mirrors are exempt.
    //
    // Ceiling moved 48 → 50 (2026-10-28) with the knowledge graph's stored half (1278,
    // PRD 38 §4.2), adjudicated rather than counted — neither is a thing a person opens
    // on its own:
    //  - `project_fact_relations` is an EDGE between two NodeRefs (two `project_facts`
    //    keys, or a fact and a source path). No title, no status; it is read only as part
    //    of a server-built graph, and its single writer (`writeKnowledge`) enforces the
    //    ≤ 500-row batch, the "extracted is never stored" rule and the version bump that
    //    invalidates every cached graph. A generic PATCH would bypass all three — the
    //    `job_invites` family reason, with `project_facts` (0276, predates the series)
    //    as the unregistered parent.
    //  - `knowledge_scopes` is a per-root REVIEW DIGEST: one row per reviewed directory,
    //    upserted by that same writer, with a `last_digest` that names the graph state the
    //    cache keys on. Editing it by hand would be a false statement about a review.
    //
    // Ceiling moved 50 → 52 (2026-11-07) with pack sync's storage (1300, PRD 41 A11 rule 4a), adjudicated:
    //  - `knowledge_extracted_index` is a LOCATOR (hash → byte range of a bundle object); no title, no status.
    //  - `knowledge_sources` is the current source list of a root, written only by the pack-sync transaction;
    //    a hand edit would be a false statement about what a review saw.
    //
    // Ceiling moved 52 → 54 (2026-11-07) with pack sync's manifest (1301, PRD 41 A11 rule 4b), adjudicated:
    //  - `knowledge_sync_leaves` is the client-computed digest of each row a root synced: written only by the pack
    //    transaction; a hand edit would make the server's manifest lie about what the root holds.
    //  - `knowledge_sync_roots` is a root's generation counter, advanced by a conditional UPDATE so concurrent packs
    //    have one winner; a generic PATCH of `generation` would break that.
    //
    // Ceiling moved 54 → 55 (2026-11-07) with pack sync's incremental digests (1302, PRD 41 A11 rule 4b), adjudicated:
    //  - `knowledge_sync_buckets` is the stored digest of each of a root's 4,096 manifest buckets, recomputed only for the
    //    buckets a pack touched inside its transaction; a hand edit would make the root digest lie.
    //
    // Ceiling moved 55 → 63 (2026-11-17) with run outcomes (1342), run deltas (1344) and the human-scoring switch
    // (1349), PRD 41 — adjudicated, each with a bespoke single writer:
    //  - `run_features`, `run_commit_attributions`, `run_outcome_labels` are the PRIMARY-track MIRROR of the
    //    operational endpoint's run-outcome tables (transactional 0032): empty in production wherever the
    //    operational endpoint is split out — the reason the 1217 replay mirrors and `brain_chat_steps` are exempt.
    //    Written only by `runOutcomes/runOutcomeStore.ts`; a hand-edited label is a training signal nobody observed.
    //  - `run_outcome_training_consent` and `person_score_settings` are ONE-ROW-PER-TENANT governance decisions
    //    keyed by `tenant_id` (no identity of their own; no row = the plan default), read through
    //    `runOutcomes/trainingStore.ts` (its single upsert records `decided_by`) and `people/personScoreRead.ts`.
    //    Flipping either is a DPIA-gated admin decision that records who decided; a generic PATCH would be a
    //    consent decision with no accountable decider.
    //  - `run_deltas` is a DIGEST-keyed record written only by the sync mirror importer inside the push
    //    transaction (`runDelta/runDeltaStore.ts`), its evidence an R2 blob under that digest; a hand edit would
    //    make the digest lie. `run_delta_dimensions` / `run_delta_findings` are its cascaded children with no
    //    identity of their own (the findings also carry a model-stamped embedding the backfill sweep owns).
    //
    // Ceiling moved 63 → 68 (2026-12-04) with preview resource leases (1372) and the Daily AI Brief (1375),
    // adjudicated:
    //  - `preview_resource_leases` is an admission-control lease with a deadline, reserved through
    //    `preview_reserve_resources`; a hand edit would bypass the host and tenant limits.
    //  - `ai_brief_items`, `ai_brief_issues` and `ai_brief_recommendations` are global platform content written
    //    only by the daily brief pipeline (`aiBrief/aiBriefRepository.ts`) after validation; a generic PATCH would
    //    publish unassessed text to the blog and the digest email.
    //  - `ai_brief_issue_items` and `ai_brief_recommendation_items` are their join rows, with no identity of their own.
    //
    // The Daily AI Brief's staging tables (1379: `ai_brief_days`, `ai_brief_candidates`, `ai_brief_source_runs`,
    // `ai_brief_item_sources`) did NOT move the ceiling: they are registered, read-only, in `growth/entities.ts`.
    // Ceiling moved 68 → 71 (2026-12-07) with the zero-cost platform's and the API wallet's tables, adjudicated
    // rather than counted — none is a thing a person opens:
    //  - `operation_runs` has no `tenant_id` AT ALL (platform operations, adjudicated in check-tenant-column.mjs): the
    //    catalog registers into the tenant-scoped `objects` table, so it structurally cannot be entered. Written only
    //    by `runOperation`; read as the newest run per operation by the superadmin Operations page.
    //  - `api_wallet_funding` is ONE ROW PER TENANT of auto-reload SETTINGS holding a saved payment-method reference;
    //    a credential-adjacent row the generic reader must not publish (the `lti_registrations` reason).
    //  - `api_statement_sends` is a DEDUPE KEY (tenant x statement month): its primary key is the claim, an insert
    //    the loser of a race does not make. Nobody opens a claim.
    expect(missing.length, `uncovered: ${missing.join(', ')}`).toBeLessThan(71);
  });

  it('declares nothing that no migration creates', () => {
    const phantom = ENTITY_CATALOG.filter((e) => !created.has(e.name)).map((e) => e.name);
    expect(phantom).toEqual([]);
  });
});

describe('reflection', () => {
  it('addresses every writable entity by a single-column primary key', () => {
    for (const def of ENTITY_CATALOG) {
      if (!def.writable) continue;
      expect(def.primaryKey, `${def.name} is writable with no primary key`).not.toBeNull();
    }
  });

  it('scopes every writable entity to a tenant', () => {
    // The one rule a generic writer cannot be trusted to remember per table.
    for (const def of ENTITY_CATALOG) {
      if (!def.writable) continue;
      expect(def.tenantKey, `${def.name} is writable with no tenant column`).not.toBeNull();
    }
  });

  it('makes tenant-less readability opt-in, never inferred', () => {
    // `email_otp_challenges` has no tenant column either, and its rows are
    // one-time codes against email addresses. Inferring "no tenant ⇒ global"
    // would serve them to every tenant.
    const tenantless = ENTITY_CATALOG.filter((e) => !e.tenantKey);
    expect(tenantless.length).toBeGreaterThan(0);
    const readable = tenantless.filter((e) => e.readable).map((e) => e.name).sort();
    expect(readable).toEqual(['cities', 'countries', 'stage_lookup', 'web_search_robots']);
  });

  it('never exposes a column that names a secret', () => {
    const leaked: string[] = [];
    for (const def of ENTITY_CATALOG) {
      for (const c of def.columns) {
        // Credential-shaped names only: a `document_hash` or a `request_hash`
        // is a checksum, and withholding those was the first version's bug.
        if (/(^|_)(secret|password|passphrase|ciphertext)(_|$)|(token|code|password)_hash|(api|private|signing)_key|(access|refresh|guest)_token/.test(c.name)) {
          leaked.push(`${def.name}.${c.name}`);
        }
      }
    }
    expect(leaked).toEqual([]);
  });

  it('never lets a caller write identity, tenancy or bookkeeping', () => {
    for (const def of ENTITY_CATALOG) {
      for (const c of def.columns) {
        if (['id', 'tenant_id', 'created_at', 'updated_at', 'object_id'].includes(c.name)) {
          expect(c.writable, `${def.name}.${c.name} is writable`).toBe(false);
        }
      }
    }
  });

  it('gives every entity something to order by', () => {
    // An unordered page is a page that changes under the reader between clicks.
    for (const def of ENTITY_CATALOG) {
      expect(def.orderKey ?? def.primaryKey, `${def.name} has no ordering column`).not.toBeNull();
    }
  });

  it('keeps redacted columns out of the title and the ordering key', () => {
    for (const def of ENTITY_CATALOG) {
      const public_ = new Set(def.columns.map((c) => c.key));
      if (def.titleKey) expect(public_.has(def.titleKey)).toBe(true);
      if (def.orderKey) expect(public_.has(def.orderKey)).toBe(true);
    }
  });
});

describe('singularize', () => {
  it('handles the plural shapes this schema actually uses', () => {
    expect(singularize('job_applications')).toBe('job_application');
    expect(singularize('companies')).toBe('company');
    expect(singularize('boxes')).toBe('box');
    expect(singularize('addresses')).toBe('address');
    expect(singularize('progress')).toBe('progress');
    expect(singularize('bottleneck_analysis')).toBe('bottleneck_analysi');
  });

  it('is overridden wherever the mechanical answer is wrong', () => {
    // `bottleneck_analysis` above proves the rule has limits — which is why an
    // entity may state its kind, and why the roster kinds are asserted against
    // the manifest rather than derived.
    const application = findEntity('hiring', 'job_applications');
    expect(application?.kind).toBe('application');
  });
});

describe('the roster and the catalog', () => {
  it('gives all fifteen seats an entity scope', () => {
    for (const domain of DOMAINS) expect(isEntityScope(domain)).toBe(true);
    expect(isEntityScope('kernel')).toBe(true);
    expect(isEntityScope('nonsense')).toBe(false);
  });
});

describe('catalog_items through the generic surface (1263)', () => {
  // Templates live in `catalog_items` since 1263, and their one writer is
  // `templates/catalogTemplateStore.ts` — it owns publication and bumps the
  // catalogue's cache tokens. A generic PATCH could publish a template past both.
  it('is read-only', () => {
    const def = findEntity('kernel', 'catalog_items');
    expect(def).not.toBeNull();
    expect(def!.readable).toBe(true);
    expect(def!.writable).toBe(false);
  });

  // A 'private' canvas template is its author's alone; only the template use case
  // knows who is asking, so the generic reader filters those rows out.
  it('never returns a private canvas template', () => {
    const def = findEntity('kernel', 'catalog_items')!;
    expect(def.visibleRows).toBe(CATALOG_BROWSABLE_ROWS);
  });

  it('is the only kernel entity carrying a row filter', () => {
    const filtered = entitiesForScope('kernel').filter((d) => d.visibleRows !== null).map((d) => d.name);
    expect(filtered).toEqual(['catalog_items']);
  });
});
