import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (rel: string): string =>
  readFileSync(fileURLToPath(new URL(rel, import.meta.url).href), 'utf8');

describe('public API route ordering', () => {
  it('mounts public marketplace feeds before the catch-all domain router', () => {
    // The composition root applies `ROUTE_MOUNT_GROUPS` in order; the group that owns each mount
    // must be listed before `mountDomainRoutes`, which must be the last entry.
    const registry = read('../../composition/routeMountGroups.ts');
    const order = registry.slice(registry.indexOf('ROUTE_MOUNT_GROUPS:'));
    const groupPosition = (name: string): number => order.indexOf(`  ${name},`);

    const domainGroup = groupPosition('mountDomainRoutes');
    expect(domainGroup).toBeGreaterThan(-1);
    expect(read('../../composition/mountDomainRoutes.ts')).toContain("app.route('/api', createDomainRoutes(");

    const publicMounts: Array<{ mount: string; file: string; group: string }> = [
      {
        mount: "app.route('/api/marketplace-stats', createMarketplaceStatsRoutes(db))",
        file: '../../composition/mountWebhookAndAuthRoutes.ts',
        group: 'mountWebhookAndAuthRoutes',
      },
      {
        mount: "app.route('/api/knowledge-market',  createKnowledgeMarketRoutes(db))",
        file: '../../composition/mountBoardsAndRepoRoutes.ts',
        group: 'mountBoardsAndRepoRoutes',
      },
    ];

    for (const { mount, file, group } of publicMounts) {
      expect(read(file).indexOf(mount), `${mount} must remain registered`).toBeGreaterThan(-1);
      expect(groupPosition(group), `${group} must be registered`).toBeGreaterThan(-1);
      expect(groupPosition(group), `${mount} must precede the catch-all domain router`).toBeLessThan(domainGroup);
    }
  });

  it('regression: mountDomainRoutes stays the last mount group (catch-all /api/:domain/* would shadow later groups)', () => {
    const registry = read('../../composition/routeMountGroups.ts');
    const list = registry.slice(registry.indexOf('ROUTE_MOUNT_GROUPS:'));
    const body = list.slice(list.indexOf('= [') + 3, list.indexOf('];'));
    const entries = body
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    expect(entries.length).toBeGreaterThan(1);
    expect(entries[entries.length - 1]).toBe('mountDomainRoutes');
  });
});
