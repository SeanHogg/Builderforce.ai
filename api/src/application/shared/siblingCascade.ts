import { and, eq, inArray, notExists, sql } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import type { CacheEnv } from '../../infrastructure/cache/readThroughCache';
import {
  agentHosts,
  brainChats,
  brainChatSteps,
  executionClaimEvidence,
  executionClaims,
  executions,
  projectSites,
  runCommitAttributions,
  runContextState,
  runFeatures,
  runModelOutcomes,
  runOutcomeLabels,
  runOutcomeTrainingConsent,
  toolAuditDaily,
  toolAuditEvents,
  usageSnapshots,
} from '../../infrastructure/database/schema';
import { appsDatabaseOf } from '../ide/appsDatabase';
import { invalidateProjectPublishedAfterDelete } from '../ide/sitePublished';
import {
  SITE_HOST_COLUMNS,
  invalidateCustomDomainAfterDelete,
  invalidateSiteAfterDelete,
  type SiteHosts,
} from '../ide/siteHosting';
import { runTelemetryDatabase } from './runTelemetryDatabase';
import { chunked } from './chunked';

/**
 * THE CASCADES THE SPLIT-OUT DATABASES CANNOT RECEIVE FROM CORE.
 *
 * On one database, deleting a tenant, project, agent host or segment took its rows in
 * other tables with it through `ON DELETE CASCADE` / `SET NULL`. With the apps runtime
 * and the agent-run telemetry on their own endpoints those keys cannot exist — Postgres
 * does not enforce one across databases — so the delete path performs the step each
 * constraint used to. Everything below these rows that still cascades INSIDE its own
 * database (site collections under `project_sites`, evidence under a claim) is left to
 * that database's keys.
 *
 * Called AFTER the core delete has committed, so a core delete that fails never strands
 * a parent without its children. When a sibling is not split out, the core keys have
 * already cascaded and these statements find nothing.
 *
 * Tenant erasure deletes claims/evidence too (1238/0018: BEFORE DELETE honours
 * `SET LOCAL app.retention = 'on'` in the same neon-http batch). That unblocks
 * `tool_audit_events` (RESTRICT). Host/segment cascades still skip cited events —
 * those claims belong to executions that are not being erased.
 */

/** neon-http: SET LOCAL only lasts for this batch (one transaction). */
async function withRetention(db: Db, statements: unknown[]): Promise<void> {
  if (statements.length === 0) return;
  await db.batch([
    db.execute(sql`SET LOCAL app.retention = 'on'`),
    ...statements,
  ] as unknown as Parameters<Db['batch']>[0]);
}

/** Trail rows no claim cites — the only ones the cascade may delete. */
const uncited = notExists(
  sql`(SELECT 1 FROM ${executionClaimEvidence} WHERE ${executionClaimEvidence.toolAuditEventId} = ${toolAuditEvents.id})`,
);

/** Statements are chunked so an id list never builds an unbounded `IN`. */
const CHUNK = 1000;
const chunks = <T>(list: readonly T[]): T[][] => chunked(list, CHUNK);

/** How many after-delete cache drops run at once, so a large reseed does not fan out unbounded. */
const CACHE_DROP_BATCH = 25;

/** Each host name once (custom domains compare case-insensitively, as their cache key does). */
function distinctHosts(hosts: readonly SiteHosts[]): { subdomains: string[]; customDomains: string[] } {
  const subdomains = new Set<string>();
  const customDomains = new Set<string>();
  for (const site of hosts) {
    if (site.subdomain) subdomains.add(site.subdomain);
    if (site.customDomain) customDomains.add(site.customDomain.toLowerCase());
  }
  return { subdomains: [...subdomains], customDomains: [...customDomains] };
}

/**
 * After a workspace's projects are deleted: their sites go, their run outcomes and PRD 41 run
 * features lose the project (the `ON DELETE SET NULL` a cross-database key cannot carry — the run
 * still teaches the tenant's router and models), and EVERY cache keyed on what was deleted is dropped:
 * each project's "published" verdict (live preview) and each site's subdomain and custom-domain
 * lookups. THE one place every project delete passes through (the project service, the demo reseed,
 * an import rollback), so no caller can delete a site and leave it served for a TTL — whether or not
 * a storage purge is wired or ran. Each drop is the now-and-later `*AfterDelete` double drop.
 *
 * The host names come from two reads, unioned and de-duplicated: `hostsBeforeDelete`, which every
 * caller reads with `siteHostsOf` BEFORE its core project delete (with the apps database not split
 * out, the core foreign key removes the site rows together with the project, so they cannot be read
 * afterwards), and the rows this site delete removes (`RETURNING`), which catch a site published
 * between that read and the delete on a split-out apps database.
 */
export async function cascadeProjectDelete(
  core: Db,
  env: CacheEnv,
  tenantId: number,
  projectIds: readonly number[],
  hostsBeforeDelete: readonly SiteHosts[],
): Promise<void> {
  if (projectIds.length === 0) return;
  const hosts: SiteHosts[] = [...hostsBeforeDelete];
  for (const ids of chunks(projectIds)) {
    hosts.push(...await appsDatabaseOf(core).delete(projectSites).where(inArray(projectSites.projectId, ids))
      .returning(SITE_HOST_COLUMNS));
    await runTelemetryDatabase(core).update(runModelOutcomes).set({ projectId: null }).where(inArray(runModelOutcomes.projectId, ids));
    await runTelemetryDatabase(core).update(runFeatures).set({ projectId: null }).where(inArray(runFeatures.projectId, ids));
  }
  const { subdomains, customDomains } = distinctHosts(hosts);
  const drops: Array<() => Promise<void>> = [
    ...projectIds.map((projectId) => () => invalidateProjectPublishedAfterDelete(env, projectId, tenantId)),
    ...subdomains.map((subdomain) => () => invalidateSiteAfterDelete(env, subdomain)),
    ...customDomains.map((hostname) => () => invalidateCustomDomainAfterDelete(env, hostname)),
  ];
  for (const batch of chunked(drops, CACHE_DROP_BATCH)) await Promise.all(batch.map((drop) => drop()));
}

/** After a workspace is deleted: its sites and its run telemetry go; its scored
 *  outcomes are detached from it (`SET NULL`), as they were on core. */
export async function cascadeTenantDelete(core: Db, tenantId: number): Promise<void> {
  // No published-verdict invalidation here (unlike a project delete): the tenant's runs, and so its previews, die with the tenant.
  await appsDatabaseOf(core).delete(projectSites).where(eq(projectSites.tenantId, tenantId));
  const telemetry = runTelemetryDatabase(core);
  // Claims first (CASCADE evidence), then the trail — RESTRICT no longer blocks.
  await withRetention(telemetry, [
    telemetry.delete(executionClaims).where(eq(executionClaims.tenantId, tenantId)),
    telemetry.delete(toolAuditEvents).where(eq(toolAuditEvents.tenantId, tenantId)),
    telemetry.delete(toolAuditDaily).where(eq(toolAuditDaily.tenantId, tenantId)),
    telemetry.delete(usageSnapshots).where(eq(usageSnapshots.tenantId, tenantId)),
    telemetry.delete(runContextState).where(eq(runContextState.tenantId, tenantId)),
    telemetry.delete(brainChatSteps).where(eq(brainChatSteps.tenantId, tenantId)),
    // PRD 41 §D1 run outcomes (same operational endpoint): a workspace's training data,
    // person ids included, goes with the workspace.
    telemetry.delete(runFeatures).where(eq(runFeatures.tenantId, tenantId)),
    telemetry.delete(runCommitAttributions).where(eq(runCommitAttributions.tenantId, tenantId)),
    telemetry.delete(runOutcomeLabels).where(eq(runOutcomeLabels.tenantId, tenantId)),
    telemetry.delete(runOutcomeTrainingConsent).where(eq(runOutcomeTrainingConsent.tenantId, tenantId)),
  ]);
  await telemetry.update(runModelOutcomes).set({ tenantId: null, projectId: null }).where(eq(runModelOutcomes.tenantId, tenantId));
}

/** After an agent host is deleted: the telemetry it posted goes with it. */
export async function cascadeAgentHostDelete(core: Db, tenantId: number, agentHostId: number): Promise<void> {
  const telemetry = runTelemetryDatabase(core);
  await withRetention(telemetry, [
    telemetry.delete(toolAuditEvents)
      .where(and(eq(toolAuditEvents.tenantId, tenantId), eq(toolAuditEvents.agentHostId, agentHostId), uncited)),
    telemetry.delete(usageSnapshots)
      .where(and(eq(usageSnapshots.tenantId, tenantId), eq(usageSnapshots.agentHostId, agentHostId))),
  ]);
}

/** What a segment owns on the telemetry side, captured BEFORE the segment's core rows
 *  are erased — afterwards nothing on core can say which runs and hosts were its. */
export interface SegmentTelemetryKeys {
  tenantId: number;
  segmentId: string;
  executionIds: number[];
  agentHostIds: number[];
  /** The segment's chats — their run steps (`brain_chat_steps`) go with them. */
  chatIds: number[];
}

export async function collectSegmentTelemetryKeys(core: Db, tenantId: number, segmentId: string): Promise<SegmentTelemetryKeys> {
  const [runs, hosts, chats] = await Promise.all([
    core.select({ id: executions.id }).from(executions)
      .where(and(eq(executions.tenantId, tenantId), eq(executions.segmentId, segmentId))),
    core.select({ id: agentHosts.id }).from(agentHosts)
      .where(and(eq(agentHosts.tenantId, tenantId), eq(agentHosts.segmentId, segmentId))),
    core.select({ id: brainChats.id }).from(brainChats)
      .where(and(eq(brainChats.tenantId, tenantId), eq(brainChats.segmentId, segmentId))),
  ]);
  return { tenantId, segmentId, executionIds: runs.map((r) => r.id), agentHostIds: hosts.map((h) => h.id), chatIds: chats.map((c) => c.id) };
}

/**
 * After a segment is erased (DSR / right-to-erasure): the telemetry of its runs and
 * hosts goes, and the run steps of its chats. Rows copied from core still carry `segment_id`; rows written since the
 * move do not (the operational endpoint has no default-segment trigger), so they are
 * found through the run or host they belong to.
 */
export async function cascadeSegmentDelete(core: Db, keys: SegmentTelemetryKeys): Promise<void> {
  const telemetry = runTelemetryDatabase(core);
  const { tenantId, segmentId } = keys;
  const statements: unknown[] = [
    telemetry.delete(toolAuditEvents)
      .where(and(eq(toolAuditEvents.tenantId, tenantId), eq(toolAuditEvents.segmentId, segmentId), uncited)),
    telemetry.delete(usageSnapshots)
      .where(and(eq(usageSnapshots.tenantId, tenantId), eq(usageSnapshots.segmentId, segmentId))),
  ];
  for (const ids of chunks(keys.executionIds)) {
    statements.push(
      telemetry.delete(toolAuditEvents)
        .where(and(eq(toolAuditEvents.tenantId, tenantId), inArray(toolAuditEvents.executionId, ids), uncited)),
      telemetry.delete(usageSnapshots)
        .where(and(eq(usageSnapshots.tenantId, tenantId), inArray(usageSnapshots.executionId, ids))),
    );
  }
  for (const ids of chunks(keys.agentHostIds)) {
    statements.push(
      telemetry.delete(toolAuditEvents)
        .where(and(eq(toolAuditEvents.tenantId, tenantId), inArray(toolAuditEvents.agentHostId, ids), uncited)),
      telemetry.delete(usageSnapshots)
        .where(and(eq(usageSnapshots.tenantId, tenantId), inArray(usageSnapshots.agentHostId, ids))),
    );
  }
  for (const ids of chunks(keys.chatIds)) {
    statements.push(telemetry.delete(brainChatSteps)
      .where(and(eq(brainChatSteps.tenantId, tenantId), inArray(brainChatSteps.chatId, ids))));
  }
  await withRetention(telemetry, statements);
}
