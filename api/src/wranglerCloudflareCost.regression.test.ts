/**
 * Cloudflare cost (docs/specs/zero-cost-platform.md §3.2): the managed host has its own
 * `basic` container class, the run sandbox sleeps after 3 minutes, and the L2 cache is on.
 * These read the SOURCE and the wrangler files, because the Workers runtime accepts any value.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (rel: string): string => readFileSync(fileURLToPath(new URL(rel, import.meta.url).href), 'utf8');

/** The `[[containers]]` block of one class. */
function containerBlock(toml: string, className: string): string {
  const blocks = toml.split(/^\[\[containers\]\]/m).slice(1).map((b) => b.split(/^\[/m)[0] ?? '');
  const block = blocks.find((b) => new RegExp(`class_name\\s*=\\s*"${className}"`).test(b));
  if (!block) throw new Error(`no [[containers]] block for ${className}`);
  return block;
}

describe('regression: Cloudflare cost wrangler config', () => {
  const toml = read('../wrangler.toml');

  it('regression: the managed AgentHost has its own container class on the basic instance type', () => {
    const block = containerBlock(toml, 'ManagedAgentHostContainerDO');
    expect(block).toMatch(/instance_type\s*=\s*"basic"/);
    expect(toml).toMatch(/name\s*=\s*"MANAGED_AGENT_HOST_CONTAINER"\s*\nclass_name\s*=\s*"ManagedAgentHostContainerDO"/);
  });

  it('regression: the run sandbox stays on standard-1', () => {
    expect(containerBlock(toml, 'AgentContainerDO')).toMatch(/instance_type\s*=\s*"standard-1"/);
  });

  it('regression: the new container class is declared by a new SQLite migration tag', () => {
    const tags = [...toml.matchAll(/^tag\s*=\s*"v(\d+)"/gm)].map((m) => Number(m[1]));
    expect(new Set(tags).size).toBe(tags.length);
    const migration = toml.split(/^\[\[migrations\]\]/m).slice(1).find((b) => b.includes('ManagedAgentHostContainerDO'));
    expect(migration).toMatch(/new_sqlite_classes\s*=\s*\[[^\]]*"ManagedAgentHostContainerDO"/);
  });

  it('regression: the L2 cache is on in every wrangler file that defines vars', () => {
    for (const file of ['../wrangler.toml', '../wrangler.gateway.toml', '../wrangler.sites.toml']) {
      expect(read(file), file).toMatch(/^CACHE_L2_KV\s*=\s*"true"/m);
    }
  });

  it('regression: the run sandbox container sleeps after 3 minutes', () => {
    expect(read('./infrastructure/relay/AgentContainerDO.ts')).toMatch(/RUN_SANDBOX_SLEEP_AFTER\s*=\s*'3m'/);
  });

  it('regression: the class is exported from the Worker entry', () => {
    expect(read('./index.ts')).toMatch(/export \{ ManagedAgentHostContainerDO \}/);
  });
});
