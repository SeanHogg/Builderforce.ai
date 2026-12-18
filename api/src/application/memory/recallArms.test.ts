import { describe, expect, it, vi } from 'vitest';
import { capturingDb, filtersTenant } from '../../test/capturedWhere';
import type { Env } from '../../env';
import { recall } from './memoryService';
import { dbRecallArmSource, type RecallArmInput, type RecallArmSource, type RecalledRow } from './recallArms';

/** No embedding key (so no query vector) and every cost lever off (so the cut is a plain top-n). */
const env = { COST_LEVERS_ALL: 'off' } as unknown as Env;
const T0 = Date.UTC(2026, 0, 1);

function scoped(key: string, scopeKind: string, importance: number): RecalledRow {
  return {
    id: `scoped:${scopeKind}:${key}`, key, content: `${key} text`, scopeKind, origin: 'agent',
    expiresAt: null, vectorScore: 0, importance, updatedAt: new Date(T0),
  };
}

describe('dbRecallArmSource', () => {
  it('reads the scoped store tenant-scoped and skips both vector arms without a query vector', async () => {
    const { db, wheres } = capturingDb([]);
    const arms = await dbRecallArmSource(db).load({
      tenantId: 7, chain: [{ kind: 'tenant', id: 0 }], query: 'deploy window', perArm: 8, queryVector: Promise.resolve(null),
    });
    expect(arms).toEqual({ vector: [], text: [] });
    expect(wheres).toHaveLength(1);
    expect(filtersTenant(wheres[0]!, 'agent_memory', 7)).toBe(true);
  });

  it('regression: every arm read — scoped lexical, project lexical, both ANN reads and the hydrate — is tenant-scoped', async () => {
    // Every awaited read returns this row, so the project ANN nominates `k` and the hydrate runs.
    const row = { key: 'k', content: 'c', scopeKind: 'tenant', origin: 'agent', expiresAt: null, importance: 0.5, updatedAt: null, score: 0.5, fileAnchors: null };
    const { db, wheres } = capturingDb([row]);
    await dbRecallArmSource(db).load({
      tenantId: 7,
      chain: [{ kind: 'ticket', id: 9 }, { kind: 'project', id: 42 }, { kind: 'tenant', id: 0 }],
      query: 'deploy window',
      perArm: 8,
      queryVector: Promise.resolve('[0.1,0.2]'),
    });
    const scoped = wheres.filter((w) => w.sql.includes('"agent_memory"'));
    const project = wheres.filter((w) => w.sql.includes('"project_facts"'));
    expect(scoped).toHaveLength(2); // lexical + ANN
    expect(project).toHaveLength(3); // lexical + ANN + hydrate
    expect(scoped.length + project.length).toBe(wheres.length);
    for (const w of scoped) expect(filtersTenant(w, 'agent_memory', 7)).toBe(true);
    for (const w of project) expect(filtersTenant(w, 'project_facts', 7)).toBe(true);
  });
});

describe('recall with an injected arm source', () => {
  it('hands the source the caller chain, tenant and widened per-arm pull, then ranks what it returns', async () => {
    const load = vi.fn(async (_input: RecallArmInput) => ({
      vector: [],
      text: [scoped('low', 'tenant', 0.1), scoped('high', 'tenant', 0.9), scoped('high', 'ticket', 0.2)],
    }));
    const armSource: RecallArmSource = { load };
    const { db } = capturingDb([]);
    const result = await recall(env, db, { tenantId: 3, ticketId: 44 }, 'anything', 2, { armSource, now: () => T0 });

    expect(load).toHaveBeenCalledTimes(1);
    const input = load.mock.calls[0]?.[0];
    expect(input?.tenantId).toBe(3);
    expect(input?.perArm).toBe(8);
    expect(input?.chain).toEqual([{ kind: 'ticket', id: 44 }, { kind: 'tenant', id: 0 }]);
    // `high` survives once, at its narrowest (ticket) scope, ahead of `low`.
    expect(result).toEqual({
      ok: true,
      query: 'anything',
      entries: [
        { key: 'high', content: 'high text', scope: 'ticket', origin: 'agent', expiresAt: null },
        { key: 'low', content: 'low text', scope: 'tenant', origin: 'agent', expiresAt: null },
      ],
    });
  });

  it('reports a failing source as a failed recall, not an empty one', async () => {
    const armSource: RecallArmSource = { load: async () => { throw new Error('store down'); } };
    const { db } = capturingDb([]);
    const result = await recall(env, db, { tenantId: 3 }, 'q', 1, { armSource });
    expect(result).toEqual({ ok: false, error: 'store down' });
  });
});
