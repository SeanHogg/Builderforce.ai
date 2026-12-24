import { describe, expect, it } from 'vitest';
import { orderByoSeeds } from './byoSeedOrder';
import { REGISTRY_CATALOG_VIEW } from './catalogView';
import { withTenantRoutingRows, type TenantRoutingRow } from '../modelArtifacts/tenantRoutingRows';

const row: TenantRoutingRow = {
  model: 'evermind/models/7/art1',
  vendor: 'evermind',
  tier: 'STANDARD',
  residency: 'cloud',
  roles: ['code'],
  promoted: true,
  slug: 'support',
  artifactId: 'art1',
  traceId: null,
};
const view = withTenantRoutingRows(REGISTRY_CATALOG_VIEW, [row]);
const accounts = (connected: string[], tenantModels?: string[]) => ({
  connectedByo: new Set(connected),
  vendorPriority: connected,
  providerPriorities: connected.map((vendor, i) => ({ vendor, priority: i + 1 })),
  openRouterConnections: [],
  selectedModels: {},
  ...(tenantModels ? { tenantModels } : {}),
});
const call = { agentic: true, role: 'code' as const, demotedVendors: new Set<string>() };

describe('orderByoSeeds — tenant models', () => {
  it('regression: no tenant models leaves the order unchanged', () => {
    expect(orderByoSeeds(accounts(['minimax']), call, view)).toEqual(orderByoSeeds(accounts(['minimax'], []), call, view));
  });

  it('a tenant model joins the role ranking beside the connected accounts', () => {
    const { merged, ordered } = orderByoSeeds(accounts(['minimax'], [row.model]), call, view);
    expect(merged).not.toContain(row.model);
    expect(ordered).toContain(row.model);
  });

  it('nothing connected: no tenant model joins (it seeds through the plan pool instead)', () => {
    expect(orderByoSeeds(accounts([], [row.model]), call, view).ordered).toEqual([]);
  });
});
