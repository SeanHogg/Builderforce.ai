/**
 * WHICH connected agent host may carry a workspace's provider call (`hostEgress.ts` is the
 * transport that then uses it), or be handed its work without being named: a broadcast, a
 * failover, a project-memory sync.
 *
 * A host sees the whole request, so it carries one only when it was registered by someone who is
 * NOW an active Manager or above in the workspace (a trusted host), or by the person making the
 * call. Registering a host stays open to every member; a host whose registrant is unknown is not
 * trusted. A call with no person behind it (an agent-host key, the daily sweep) uses trusted hosts.
 *
 * The cached value does not depend on the caller: it holds the workspace's newest trusted host and
 * each registrant's newest host, and the choice for one caller is made from it in memory.
 */
import { and, desc, eq, isNotNull, ne, or, sql, type SQL } from 'drizzle-orm';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { LIST_ROW_CAP } from '../../domain/shared/boundedInt';
import { ROLE_ORDER, TenantRole } from '../../domain/shared/types';
import { agentHostOnlineCondition } from '../../infrastructure/database/agentHostOnline';
import { buildDatabase, type Db } from '../../infrastructure/database/connection';
import { agentHosts, tenantMembers, users } from '../../infrastructure/database/schema';
import type { Env } from '../../env';
import { getOrSetCached, invalidateCached } from '../../infrastructure/cache/readThroughCache';
import { providerForVendor, type LlmProvider } from './llmProviderCatalog';
import { vendorRequiresLocalEgress } from './vendors/registry';
import type { VendorId } from './vendors/types';

/**
 * How long a tenant's "which hosts are online" answer is reused.
 *
 * Short on purpose. This IS cached — it is a DB round-trip on a per-LLM-call path, and
 * the read-through helper collapses a burst of cascade attempts into one query — but a
 * host that goes offline, or whose registrant is demoted, must stop being chosen quickly.
 * So every write that can change the answer drops it ({@link invalidateOnlineAgentHost}): the
 * next read in that location is fresh. Elsewhere the old answer can last about 90 seconds: KV
 * keeps an entry for at least a minute, and an isolate may copy it just before that ends and
 * reuse its copy for 30 seconds more.
 * The fallback for a stale offline hit is cheap and self-correcting: the DO answers 409
 * `agent_host_offline` and the vendor falls straight through to direct egress.
 */
const ONLINE_HOSTS_CACHE = { kvTtlSeconds: 60, l1TtlMs: 30_000 };

/**
 * The host was registered by someone who is NOW an active, unsuspended member of its workspace,
 * with `role` or above. Columns are named through their tables: Drizzle drops the qualifier of a
 * column it renders in a select list, and these must stay tied to the outer host row.
 */
const registeredByAtLeast = (role: TenantRole): SQL<boolean> => sql<boolean>`EXISTS (
  SELECT 1 FROM ${tenantMembers} JOIN ${users} ON ${users}.id = ${tenantMembers}.user_id
  WHERE ${tenantMembers}.tenant_id = ${agentHosts}.tenant_id AND ${tenantMembers}.user_id = ${agentHosts}.registered_by
    AND ${tenantMembers}.is_active AND ${users}.is_suspended IS NOT TRUE
    AND ${tenantMembers}.role IN (${sql.join(ROLE_ORDER.slice(ROLE_ORDER.indexOf(role)).map((name) => sql`${name}`), sql`, `)}))`;

const registeredByManager = registeredByAtLeast(TenantRole.MANAGER);

const onlineHostsKey = (tenantId: number) => `llm:egress-hosts:${tenantId}`;

/** The workspace's online hosts, as the choice needs them. */
interface OnlineHosts {
  /** The newest online host registered by a current Manager or above. */
  trusted: number | null;
  /** Each registrant's newest online host. */
  byRegistrant: Record<string, number>;
  /** Whether any host is online at all. */
  anyOnline: boolean;
}

const NO_HOSTS: Readonly<OnlineHosts> = Object.freeze({ trusted: null, byRegistrant: {}, anyOnline: false });

/**
 * One statement: each registrant's newest connected host, and whether it is trusted now.
 * `DISTINCT ON` bounds the rows by registrant, so however many hosts one person connects they
 * can never push another person's out of the answer.
 */
async function readOnlineHosts(env: Env, tenantId: number): Promise<OnlineHosts> {
  const rows = await buildDatabase(env)
    .selectDistinctOn([agentHosts.registeredBy], {
      id: agentHosts.id,
      connectedAt: agentHosts.connectedAt,
      registeredBy: agentHosts.registeredBy,
      trusted: registeredByManager,
    })
    .from(agentHosts)
    .where(and(
      eq(agentHosts.tenantId, tenantId),
      eq(agentHosts.status, 'active'),
      agentHostOnlineCondition(),
      isNotNull(agentHosts.connectedAt),
    ))
    .orderBy(agentHosts.registeredBy, desc(agentHosts.connectedAt));

  const online = [...rows].sort((a, b) => Number(b.connectedAt) - Number(a.connectedAt));
  return {
    trusted: online.find((row) => row.trusted === true)?.id ?? null,
    byRegistrant: Object.fromEntries(online.flatMap((row) => (row.registeredBy ? [[row.registeredBy, row.id]] : []))),
    anyOnline: online.length > 0,
  };
}

async function onlineHosts(env: Env, tenantId: number): Promise<OnlineHosts> {
  try {
    return await getOrSetCached(
      env,
      onlineHostsKey(tenantId),
      () => readOnlineHosts(env, tenantId),
      ONLINE_HOSTS_CACHE,
    );
  } catch (error) {
    // This read sits on the hot path of every completion that has such a provider. "I could
    // not find out whether a runtime is online" must degrade to "route directly", never to a
    // failed request.
    reportCaughtError(error, {
      source: 'application/llm/egressHosts.ts',
      operation: 'onlineHosts',
      level: 'warning',
    }, { env });
    return NO_HOSTS;
  }
}

/** The host that may carry this caller's call: their own first, then a trusted one. */
function hostFor(hosts: OnlineHosts, callerUserId: string | null): number | null {
  const own = callerUserId !== null && Object.hasOwn(hosts.byRegistrant, callerUserId)
    ? hosts.byRegistrant[callerUserId]
    : undefined;
  return own ?? hosts.trusted;
}

/** The online host that may carry `callerUserId`'s provider call, or null. */
export async function onlineAgentHostId(env: Env, tenantId: number, callerUserId: string | null): Promise<number | null> {
  return hostFor(await onlineHosts(env, tenantId), callerUserId);
}

/** Is a host online, but none that may carry this caller's call? False when no host is online. */
export async function onlyUntrustedHostsOnline(env: Env, tenantId: number, callerUserId: string | null): Promise<boolean> {
  const hosts = await onlineHosts(env, tenantId);
  return hosts.anyOnline && hostFor(hosts, callerUserId) === null;
}

/**
 * Every online host that may be handed the workspace's work on behalf of `callerUserId`: the
 * trusted ones and the caller's own. The rule {@link onlineAgentHostId} chooses by, as a list read
 * live. Null = no person behind the work, so trusted hosts only.
 */
export async function hostIdsAllowedFor(
  db: Db, tenantId: number, callerUserId: string | null,
  { except = null, limit = LIST_ROW_CAP }: { except?: number | null; limit?: number } = {},
): Promise<number[]> {
  const rows = await db
    .select({ id: agentHosts.id })
    .from(agentHosts)
    .where(and(
      eq(agentHosts.tenantId, tenantId),
      eq(agentHosts.status, 'active'),
      agentHostOnlineCondition(),
      or(
        registeredByManager,
        callerUserId === null ? undefined : and(eq(agentHosts.registeredBy, callerUserId), registeredByAtLeast(TenantRole.VIEWER)),
      ),
      except === null ? undefined : ne(agentHosts.id, except),
    ))
    .limit(limit);
  return rows.map((row) => row.id);
}

/**
 * The connected providers this caller's turn skips because {@link onlyUntrustedHostsOnline}, by
 * reason, ready to merge into `unresolvedReasons`. Reads nothing for a tenant with no such vendor.
 */
export async function untrustedHostReasons(
  env: Env,
  tenantId: number,
  callerUserId: string | null,
  connectedVendorIds: Iterable<string>,
): Promise<Partial<Record<LlmProvider, 'host_not_trusted'>>> {
  const providers = [...connectedVendorIds]
    .filter((vendor) => vendorRequiresLocalEgress(vendor as VendorId))
    .flatMap((vendor) => providerForVendor(vendor) ?? []);
  if (providers.length === 0 || !(await onlyUntrustedHostsOnline(env, tenantId, callerUserId))) return {};
  return Object.fromEntries(providers.map((provider) => [provider, 'host_not_trusted' as const]));
}

/** Drop the cached online hosts, so the next dispatch sees the change instead of waiting out the
 *  TTL — call when a host connects, disconnects or is deleted, and when a member's role, membership
 *  or suspension changes. */
export async function invalidateOnlineAgentHost(env: Env, tenantId: number): Promise<void> {
  await invalidateCached(env, onlineHostsKey(tenantId));
}
