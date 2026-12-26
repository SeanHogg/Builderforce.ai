/**
 * OWN-G010 — a workforce agent's documents as the BFKP scope `agent:<agentId>`: the key grammar
 * migration 1424 shares, and the replace that goes through the one knowledge writer.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  writes: [] as Array<{ deps: Record<string, unknown>; input: { facts: Array<{ key: string; content: string; source: string; origin: string }> } }>,
  deleted: [] as string[][],
  existing: [] as Array<{ key: string; content: string }>,
}));

vi.mock('./writeKnowledge', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./writeKnowledge')>()),
  writeKnowledge: async (deps: Record<string, unknown>, input: { facts: Array<{ key: string; content: string; source: string; origin: string }> }) => {
    m.writes.push({ deps, input });
    return { factsWritten: input.facts.length, relationsWritten: 0, staleMarked: 0 };
  },
}));
vi.mock('./knowledgeWritePorts', () => ({
  knowledgeWritePortsFor: () => ({
    store: { deleteFactsByKeys: async (keys: string[]) => { m.deleted.push(keys); return keys; } },
    extracted: {},
  }),
}));

import {
  AGENT_KNOWLEDGE_SOURCE, agentFactKey, agentFactKeyPrefix, agentKnowledgeHome, replaceAgentScopeFacts,
} from './agentKnowledgeScope';
import { MAX_KNOWLEDGE_WRITE_ROWS } from './writeKnowledge';

/** A Drizzle double answering the scope's prefix read with `m.existing`. */
const db = {
  select: () => ({ from: () => ({ where: () => ({ orderBy: async () => m.existing }) }) }),
} as never;

beforeEach(() => {
  m.writes = [];
  m.deleted = [];
  m.existing = [];
});

describe('agent scope keys', () => {
  it('namespaces every fact under agent:<agentId># with a zero-padded ordinal', () => {
    expect(agentFactKeyPrefix('a-1')).toBe('agent:a-1#');
    expect(agentFactKey('a-1', 7)).toBe('agent:a-1#000007');
    expect(agentFactKey('a-1', 12)).toBe('agent:a-1#000012');
    expect(agentFactKey('a-1', 2) < agentFactKey('a-1', 10)).toBe(true);
  });

  it('keeps an explicit account home distinct from an invalid project', () => {
    expect(agentKnowledgeHome(3, 42)).toEqual({ tenantId: 3, projectId: 42 });
    expect(agentKnowledgeHome(3, null)).toEqual({ tenantId: 3, projectId: null });
    expect(agentKnowledgeHome(3, 0)).toBeNull();
  });
});

describe('replaceAgentScopeFacts', () => {
  it('writes the chunks as machine facts through writeKnowledge, unembedded, and deletes the keys the new set dropped', async () => {
    m.existing = [
      { key: 'agent:a#000000', content: 'old 0' },
      { key: 'agent:a#000001', content: 'old 1' },
      { key: 'agent:a#000002', content: 'old 2' },
    ];
    const written = await replaceAgentScopeFacts({} as never, db, { tenantId: 3, projectId: 42 }, 'a', ['new 0', 'new 1']);
    expect(written).toBe(2);
    expect(m.writes).toHaveLength(1);
    expect(m.writes[0]!.deps).toMatchObject({ tenantId: 3, projectId: 42, userId: null, embedFacts: false });
    expect(m.writes[0]!.input.facts).toEqual([
      { key: 'agent:a#000000', content: 'new 0', source: AGENT_KNOWLEDGE_SOURCE, origin: 'agent', fileAnchors: [] },
      { key: 'agent:a#000001', content: 'new 1', source: AGENT_KNOWLEDGE_SOURCE, origin: 'agent', fileAnchors: [] },
    ]);
    expect(m.deleted).toEqual([['agent:a#000002']]);
  });

  it('writes a large document in bounded batches', async () => {
    const texts = Array.from({ length: MAX_KNOWLEDGE_WRITE_ROWS + 3 }, (_, i) => `chunk ${i}`);
    await replaceAgentScopeFacts({} as never, db, { tenantId: 3, projectId: 42 }, 'a', texts);
    expect(m.writes.map((w) => w.input.facts.length)).toEqual([MAX_KNOWLEDGE_WRITE_ROWS, 3]);
    expect(m.deleted).toEqual([]);
  });
});
