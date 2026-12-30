/**
 * writtenTurnEffects — what a chat POST sets in motion. Pinned here: a `/` composer command's line is the person talking to the HOST,
 * so on a chat linked to a ticket it is NOT a `comment.added` on that ticket (an ordinary user message is).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ recordActivity: vi.fn(async (..._args: unknown[]) => undefined) }));
vi.mock('../activity/activityLog', () => ({ recordActivity: h.recordActivity }));
vi.mock('../notifications/notify', () => ({ notify: vi.fn(async () => undefined) }));
vi.mock('../ratelimit/tenantBuckets', () => ({ consumeDispatchBudget: vi.fn(async () => ({ allowed: true })) }));
vi.mock('./brainEvermindLearning', () => ({
  learnFromPersistedTurns: vi.fn(async () => ({ learned: false, reason: 'test' })),
  NOTHING_LEARNED: { learned: false, reason: 'nothing' },
}));

vi.mock('./agentReply', () => ({ agentReply: vi.fn(async () => ({})) }));

import { runWrittenTurnEffects, type WrittenTurnContext } from './writtenTurnEffects';

/** A db whose ticket-link lookup resolves to one linked ticket. */
const linkedDb = () => {
  const chain: Record<string, unknown> = {};
  for (const m of ['select', 'from']) chain[m] = () => chain;
  chain.where = async () => [{ kind: 'ticket', ref: 'T-1' }];
  return chain as never;
};

async function run(written: Array<{ role: string; content: string; metadata: string | null }>) {
  const pending: Promise<unknown>[] = [];
  const ctx = {
    env: {} as never, db: linkedDb(), chatId: 7, tenantId: 1, userId: 'u1', authToken: null,
    waitUntil: (work: Promise<unknown>) => { pending.push(work); },
    executionCtx: () => ({}) as never,
    resolveActor: async () => ({ kind: 'human', ref: 'u1', name: 'U' }) as never,
  } as unknown as WrittenTurnContext;
  await runWrittenTurnEffects(ctx, { written: written as never, writtenRows: written as never });
  await Promise.all(pending);
}

describe('runWrittenTurnEffects', () => {
  beforeEach(() => h.recordActivity.mockClear());

  it('regression: a `/` command user row on a ticket-linked chat produces no comment.added', async () => {
    await run([{ role: 'user', content: '/starter-kit react-node', metadata: JSON.stringify({ composerCommand: 'input', jobId: 'j1' }) }]);
    expect(h.recordActivity).not.toHaveBeenCalled();
  });

  it('an ordinary user message on a ticket-linked chat is still a comment.added', async () => {
    await run([{ role: 'user', content: 'Please ship Friday', metadata: null }]);
    expect(h.recordActivity).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.objectContaining({ verb: 'comment.added', targetId: 'T-1' }));
  });
});
