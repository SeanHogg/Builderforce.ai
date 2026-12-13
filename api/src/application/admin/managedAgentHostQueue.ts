/**
 * The operator's Managed AgentHost provisioning QUEUE (`GET /api/admin/managed-agent-hosts`):
 * the platform-scoped request list (`listManagedAgentHostRequests`, the ONE query the
 * tenant page shares) with each request's workspace name and the workspace's add-on
 * entitlement — status, paid host count and monthly price — read in ONE batched query,
 * so the panel can show who is asking and what they pay without a lookup per row.
 */
import { and, eq, inArray } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { settings, tenants } from '../../infrastructure/database/schema';
import {
  MANAGED_AGENT_HOST_FEATURE,
  listManagedAgentHostRequests,
} from '../tenant/managedAgentHostSubscription';
import { checkoutQuantity } from '../../domain/shared/coerce';

type RequestRow = Awaited<ReturnType<typeof listManagedAgentHostRequests>>[number];

export interface ManagedAgentHostQueueEntry extends RequestRow {
  tenantName: string | null;
  /** The workspace's add-on status (`active`, `past_due`, `cancelled`), or `none` when it never bought it. */
  entitlementStatus: string;
  /** Paid host slots on the add-on; 0 without one. */
  entitlementQuantity: number;
  /** The add-on's monthly price in cents, as the payment provider reported it; null when unknown. */
  monthlyCents: number | null;
}

interface EntitlementValue { status?: string; quantity?: number; monthlyCents?: number | null }

export async function listManagedAgentHostQueue(db: Db, status?: string): Promise<ManagedAgentHostQueueEntry[]> {
  const requests = await listManagedAgentHostRequests(db, 'platform', status);
  const tenantIds = [...new Set(requests.map((request) => request.tenantId))];
  if (tenantIds.length === 0) return [];
  const owners = await db
    .select({ id: tenants.id, name: tenants.name, value: settings.value })
    .from(tenants)
    .leftJoin(settings, and(
      eq(settings.tenantId, tenants.id),
      eq(settings.scope, 'tenant'),
      eq(settings.scopeRef, ''),
      eq(settings.feature, MANAGED_AGENT_HOST_FEATURE),
    ))
    .where(inArray(tenants.id, tenantIds));
  const byTenant = new Map(owners.map((owner) => [owner.id, owner]));
  return requests.map((request) => {
    const owner = byTenant.get(request.tenantId);
    const entitlement = (owner?.value ?? null) as EntitlementValue | null;
    return {
      ...request,
      tenantName: owner?.name ?? null,
      entitlementStatus: entitlement?.status ?? 'none',
      entitlementQuantity: entitlement ? checkoutQuantity(entitlement.quantity ?? 1) : 0,
      monthlyCents: entitlement?.monthlyCents ?? null,
    };
  });
}
