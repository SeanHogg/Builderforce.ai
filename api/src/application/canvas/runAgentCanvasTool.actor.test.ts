import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

const rewrite = vi.hoisted(() => vi.fn());
vi.mock('./rewriteBoardGraph', () => ({ rewriteBoardGraph: rewrite }));
vi.mock('../creation/sessionAccess', () => ({ requireSessionRole: vi.fn() }));
vi.mock('../workspace/manifestSource', () => ({ sessionManifestSourceFor: vi.fn() }));

const { runAgentCanvasTool } = await import('./runAgentCanvasTool');

const base = { tenantId: 7, sessionId: 's1', userId: 'u1', tool: 'canvas.objects.add', args: { kind: 'note', title: 'x' } };
const deps = { hasBoardRole: async () => true, loadOrg: async () => ({ autonomy: 'autonomous', approvals: [], agents: [{ id: 'content', tools: ['canvas.objects.add'] }] }) as never };

beforeEach(() => rewrite.mockReset().mockResolvedValue({ status: 'unchanged', revision: 1, result: {} }));

describe('who a canvas tool write is attributed to', () => {
  it('regression: a person\'s call (no agent named) is written as that user, not as an agent', async () => {
    await runAgentCanvasTool({} as Db, {} as Env, base, deps);
    expect(rewrite.mock.calls[0]![2].actor).toEqual({ type: 'user', ref: 'u1', userId: 'u1' });
  });
  it('an agent\'s call is written as the agent (manifest ref), with no person behind the write', async () => {
    await runAgentCanvasTool({} as Db, {} as Env, { ...base, agent: { id: 'content' } }, deps);
    expect(rewrite.mock.calls[0]![2].actor).toEqual({ type: 'agent', ref: 'manifest:content', userId: null });
  });
});
