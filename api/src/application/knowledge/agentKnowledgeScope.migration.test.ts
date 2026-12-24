/**
 * Migration 1424 (expand only): agent knowledge chunks copied into the agent's BFKP scope, idempotently,
 * under the SAME keys the writer builds, and the chunk table left in place for the contract push.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AGENT_FACT_ORDINAL_DIGITS, AGENT_KNOWLEDGE_SOURCE } from './agentKnowledgeScope';

const sql = readFileSync(fileURLToPath(new URL('../../../migrations/1424_agent_knowledge_bfkp_scope.sql', import.meta.url).href), 'utf8');
const code = sql.split('\n').filter((l) => !l.startsWith('--') && l.trim() !== '').join('\n');

describe('1424 agent knowledge → BFKP scope', () => {
  it('copies chunks into project_facts and nothing else, with a lock timeout', () => {
    expect(code.startsWith("SET LOCAL lock_timeout = '3s';")).toBe(true);
    expect(code).toMatch(/INSERT INTO project_facts \(tenant_id, project_id, key, content, source, origin, expires_at, created_at, updated_at\)/);
    expect(code).toMatch(/FROM agent_knowledge_chunks c/);
    expect(code).not.toMatch(/knowledge_scopes/i);
  });

  it('is idempotent and never overwrites a fact the writer has since replaced', () => {
    expect(code).toMatch(/ON CONFLICT \(tenant_id, project_id, key\) DO NOTHING;\s*$/);
    expect(code).not.toMatch(/DO UPDATE/i);
  });

  it('builds the same key, source and origin as the writer (agentKnowledgeScope.ts)', () => {
    expect(code).toContain(`'agent:' || c.agent_id || '#' || lpad(c.ordinal::text, ${AGENT_FACT_ORDINAL_DIGITS}, '0')`);
    expect(code).toContain(`'${AGENT_KNOWLEDGE_SOURCE}', 'agent'`);
  });

  it('moves only agents with a project, scoped to the agent’s own tenant', () => {
    expect(code).toMatch(/JOIN ide_agents a ON a\.id = c\.agent_id AND a\.tenant_id = c\.tenant_id/);
    expect(code).toMatch(/WHERE a\.project_id IS NOT NULL/);
  });

  it('is expand-only: the chunk table is not dropped or altered', () => {
    expect(code).not.toMatch(/\b(DROP|ALTER|DELETE|TRUNCATE)\b/i);
  });
});
