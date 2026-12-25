/**
 * Agents & runtime entities — owned by **the platform** (PRD 20 §3.2, migration 0426).
 *
 * A run, its steps and its attempts are the kernel's `run` (§2), so what remains
 * here is what the runtime MEASURES and what it CACHES. Almost all of it is
 * written by the runtime itself, which is why most of this file is read-only:
 * a cache row or a usage record edited by hand is a false statement about work
 * that already happened.
 */
import {
  aiCompetitors,
  aiEmailClassifications,
  aiToolCalls,
  aiUsageRecords,
  aiVoiceAgentCalls,
  agentCapabilityGrants,
  agentContextContributions,
  agentCredentialDelegations,
  agentDefinitionPromotions,
  agentDefinitionReleases,
  agentDefinitionVersions,
  agentOutboundInspections,
  agentBenchmarkCases,
  agentBenchmarkResults,
  agentRunPrincipals,
  deferredDispatches,
  enrichmentCache,
  executionClaimEvidence,
  executionClaims,
  executionLimits,
  geocoderCache,
  llmActionRatings,
  mergeGrantPullRequests,
  mergeGrants,
  modelLocks,
  skillFiles,
  tenantSkills,
  workflowActions,
  previewSessions,
  workforceCheckpoints,
  workforceInbox,
  workforceInboxCursors,
} from '../../../infrastructure/database/schema/agents';
import {
  modelArtifactUploadParts,
  modelArtifactUploads,
  modelArtifacts,
  modelEvals,
} from '../../../infrastructure/database/schema/models';
import {
  webSearchDocuments,
  webSearchFrontier,
  webSearchRequests,
  webSearchRequestUrls,
  webSearchRobots,
  webSearchSources,
  webSearchTerms,
} from '../../../infrastructure/database/schema/search';
import { defineDomainEntities, entity } from '../entityDefinition';

export const AGENTS_ENTITIES = defineDomainEntities('agents', [
  workflowActions,
  aiCompetitors,
  /** Cost and token accounting. Read it, chart it, never retype it. */
  entity(aiUsageRecords, { readOnly: true }),
  entity(aiToolCalls, { readOnly: true }),
  /** The thumbs a person pressed on a model's work. One row per rater per rated
   *  thing, and the router learns from it — so it is written by the vote
   *  endpoint that enforces that grain and read from everywhere else. A generic
   *  write here would be a vote nobody cast, teaching the router. */
  entity(llmActionRatings, { readOnly: true }),
  entity(aiEmailClassifications, { readOnly: true }),
  entity(aiVoiceAgentCalls, { readOnly: true }),
  /** Caches: keyed by their input, refilled by a miss, expired by their TTL. */
  entity(enrichmentCache, { readOnly: true }),
  entity(geocoderCache, { readOnly: true }),
  /** A lock is held or it is not. Editing one by hand is how two workers get the
   *  same model at the same time. */
  entity(modelLocks, { readOnly: true }),
  /** Completion provenance is append-only runtime history. */
  entity(executionClaims, { readOnly: true }),
  entity(executionClaimEvidence, { readOnly: true }),
  entity(agentDefinitionVersions, { readOnly: true }),
  entity(agentDefinitionReleases, { readOnly: true }),
  entity(agentDefinitionPromotions, { readOnly: true }),
  entity(agentRunPrincipals, { readOnly: true }),
  entity(agentCapabilityGrants, { readOnly: true }),
  entity(agentCredentialDelegations, { readOnly: true }),
  entity(executionLimits, { readOnly: true }),
  entity(agentContextContributions, { readOnly: true }),
  entity(agentOutboundInspections, { readOnly: true }),
  /** Search crawl state and the derived index are maintained by the crawler. */
  entity(webSearchSources, { readOnly: true }),
  entity(webSearchFrontier, { readOnly: true }),
  entity(webSearchRobots, { readOnly: true, global: true }),
  entity(webSearchDocuments, { readOnly: true }),
  entity(webSearchTerms, { readOnly: true, order: 'term' }),
  entity(webSearchRequests, { readOnly: true }),
  entity(webSearchRequestUrls, { readOnly: true, order: 'frontier_id' }),
  /** A live-preview capacity LEASE: which run currently holds a container instance for
   *  a preview, and why it stopped holding it. Read-only — the lease is opened and
   *  closed by the preview op and the eviction sweep, and hand-editing one is how two
   *  tenants end up believing they hold the same instance. */
  entity(previewSessions, { readOnly: true }),
  /** The workspace's OWN skills (migration 1135): procedures a run worked out and
   *  proposed, and the ones a human approved. Read-only — `status` is a REVIEW
   *  DECISION, and the whole safety property of agent-authored skills is that nothing
   *  reaches another run until a person moves a draft across that line. A generic
   *  write here is an approval nobody gave. `application/skills` owns the transition;
   *  this registration is what makes the rows readable beside the rest of the seat. */
  entity(tenantSkills, { readOnly: true }),
  /** The bundled files of a skill folder (migration 1259). Read-only for the reason
   *  the skill row is: a file under an approved skill is part of what every agent is
   *  told to do, and `application/skills` is the only writer that checks its path. */
  entity(skillFiles, { readOnly: true }),
  /** A benchmark CASE (migration 1136) — a fixed prompt plus the substrings a good
   *  answer contains. Writable: authoring and retiring cases is an ordinary
   *  administrative act, and it is the one half of the benchmark a person is meant
   *  to edit. */
  entity(agentBenchmarkCases),
  /** One scored ATTEMPT at a case. Read-only for the reason every measurement here is:
   *  the regression series IS these rows, and a hand-written score is a result nobody
   *  ran — it would move the quality trend the insights hub plots. */
  entity(agentBenchmarkResults, { readOnly: true }),
  /** The deferred one-shot dispatch queue (1333). Work in flight: the sweep claims,
   *  retries and settles each row under a lease, so a hand-moved `state` is a dispatch
   *  that runs twice or never. */
  entity(deferredDispatches, { readOnly: true }),
  /** A person's "merge into main" grant for one cloud run, and the pull request(s) it is pinned to
   *  (PRD 48 §4.6, migration 1357). Read-only AUDIT rows: a grant overrides the project's merge
   *  settings, so it is written only by the role-gated grant route and settled (consumed / voided /
   *  held) only by the PR merge sweep (`application/runtime/mergeGrants.ts`). A generic write would be
   *  a merge into main nobody granted, or a pin moved to a commit nobody saw. */
  entity(mergeGrants, { readOnly: true }),
  entity(mergeGrantPullRequests, { readOnly: true }),
  /** Cross-host workforce state (migration 1410, AE-G093): the latest checkpoint per (tenant, application,
   *  environment), the append-only agent inbox and each agent's consume cursor. Read-only: `generation` is an
   *  optimistic-lock token and `seq` a monotonic cursor, so a generic write would forge a one-owner handoff or
   *  replay/skip messages. The workforce store owns every write. */
  entity(workforceCheckpoints, { readOnly: true, order: 'saved_at' }),
  entity(workforceInbox, { readOnly: true }),
  entity(workforceInboxCursors, { readOnly: true }),
  /** The tenant's OWN model artifacts and their evals (own-model, migrations 1418+). Read-only: an artifact
   *  row states the digests of bytes in R2, verified by the one complete path (`modelArtifacts/`), and an eval
   *  is a measured score — a hand edit would be a manifest that lies or a result nobody ran. */
  entity(modelArtifacts, { readOnly: true }),
  entity(modelEvals, { readOnly: true }),
  /** An in-flight chunked upload (1425) and its parts. Read-only: the claim (`completing_at`) and the part
   *  digests are owned by the chunked-upload use cases. The parts carry no tenant column and a file's first
   *  bytes (`header_b64`), so they are restricted: never browsable, read only through their upload. */
  entity(modelArtifactUploads, { readOnly: true }),
  entity(modelArtifactUploadParts, { readOnly: true, restricted: true, order: 'created_at' }),
]);
