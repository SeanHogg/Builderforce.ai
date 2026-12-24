/**
 * regression: OWN-G010 — an agent with a project keeps its knowledge as the BFKP scope
 * `agent:<agentId>` (`knowledge/agentKnowledgeScope.ts`): ingest writes it through the knowledge
 * port, recall reads it from there, and `agent_knowledge_chunks` is never touched for it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const scope = vi.hoisted(() => ({
  facts: [] as Array<{ id: string; text: string }>,
  replace: vi.fn(),
  read: vi.fn(),
}));
vi.mock('../knowledge/agentKnowledgeScope', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../knowledge/agentKnowledgeScope')>()),
  readAgentScopeFacts: (...a: unknown[]) => scope.read(...a),
  replaceAgentScopeFacts: (...a: unknown[]) => scope.replace(...a),
}));

import { ingestAgentKnowledge, loadAgentChunks, recallAgentKnowledge } from './agentKnowledge';

/** A Drizzle double whose agent row has a project; any chunk-table access is recorded. */
function projectAgentDb() {
  const chunkTable = { reads: 0, writes: 0 };
  const db = {
    select: () => ({
      from: () => ({
        where: () => ({
          orderBy: async () => { chunkTable.reads++; return []; },
          limit: async () => [{ tenantId: 1, projectId: 42 }],
        }),
      }),
    }),
    delete: () => ({ where: async () => { chunkTable.writes++; } }),
    insert: () => ({ values: async () => { chunkTable.writes++; } }),
  };
  return { db: db as never, chunkTable };
}

beforeEach(() => {
  scope.facts = [{ id: 'agent:a#000000', text: 'A refund takes 30 days.' }];
  scope.read.mockReset().mockImplementation(async () => scope.facts);
  scope.replace.mockReset().mockImplementation(async (_env: unknown, _db: unknown, _home: unknown, _agent: unknown, texts: string[]) => {
    scope.facts = texts.map((text, i) => ({ id: `agent:a#${i}`, text }));
    return texts.length;
  });
});

describe('regression: agent knowledge as a BFKP scope', () => {
  const env = {} as never;

  it('reads the agent scope of the agent’s project, never agent_knowledge_chunks', async () => {
    const { db, chunkTable } = projectAgentDb();
    expect(await loadAgentChunks(env, db, 1, 'scope-a')).toEqual(scope.facts);
    expect(scope.read).toHaveBeenCalledWith(db, { tenantId: 1, projectId: 42 }, 'scope-a');
    expect(chunkTable.reads).toBe(0);
  });

  it('ingest replaces the scope through the knowledge port, and the next recall sees it', async () => {
    const { db, chunkTable } = projectAgentDb();
    const before = await recallAgentKnowledge(env, db, 1, 'scope-b', 'refund');
    expect(await ingestAgentKnowledge(env, db, 1, 'scope-b', [{ text: 'A refund now takes 90 days.' }])).toBe(1);
    expect(scope.replace).toHaveBeenCalledWith(env, db, { tenantId: 1, projectId: 42 }, 'scope-b', ['A refund now takes 90 days.']);
    const after = await recallAgentKnowledge(env, db, 1, 'scope-b', 'refund');
    expect(after).not.toBe(before);
    expect(after).toContain('90 days');
    expect(chunkTable.writes).toBe(0);
  });
});
