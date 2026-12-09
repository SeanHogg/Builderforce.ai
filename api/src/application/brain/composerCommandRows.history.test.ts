import { describe, expect, it, vi } from 'vitest';

vi.mock('./chatTicketAccess', () => ({ accessibleChat: vi.fn(async () => ({ id: 1 })) }));
vi.mock('../commerce/advisoryReservation', () => ({
  ADVISORY_THREAD_AI_CONTEXT_ERROR: 'blocked',
  advisoryChatAdmittedToAiContext: vi.fn(async () => true),
}));

import { listChatMessages } from './chatMessageHistory';
import { readTeamChat } from './brainScopedChats';

/** A drizzle-ish chain: every builder method returns itself and `limit` answers the next queued result. */
function fakeDb(results: unknown[][]) {
  const chain: Record<string, unknown> = {};
  for (const name of ['select', 'from', 'where', 'orderBy', 'innerJoin', 'leftJoin']) chain[name] = () => chain;
  chain.limit = async () => results.shift() ?? [];
  return chain;
}

const command = JSON.stringify({ composerCommand: 'input', jobId: 'j1' });
const reply = JSON.stringify({ composerCommand: 'reply', jobId: 'j1' });
const rowsNewestFirst = [
  { role: 'assistant', content: 'host answer', seq: 4, createdAt: new Date(0), metadata: reply },
  { role: 'user', content: '/help', seq: 3, createdAt: new Date(0), metadata: command },
  { role: 'assistant', content: 'real turn', seq: 2, createdAt: new Date(0), metadata: null },
  { role: 'user', content: 'hello', seq: 1, createdAt: new Date(0), metadata: JSON.stringify({ authoredBy: {} }) },
];

describe('composer command rows never reach a model or agent', () => {
  it('regression: readTeamChat (agent-facing) drops composer command rows', async () => {
    const db = fakeDb([[{ id: 9, ownerId: null, visibility: 'shared' }], [...rowsNewestFirst]]);
    const res = await readTeamChat(db as never, 1, {}) as { messages: Array<{ seq: number }> };
    expect(res.messages.map((m) => m.seq)).toEqual([1, 2]);
  });

  it('regression: listChatMessages (feeds the Brain) drops composer command rows and returns no metadata', async () => {
    const db = fakeDb([[...rowsNewestFirst]]);
    const res = await listChatMessages({ db, env: {}, assignments: {} } as never, 1, 9, 'u1') as Array<Record<string, unknown>>;
    expect(res.map((m) => m.seq)).toEqual([1, 2]);
    expect(res.every((m) => !('metadata' in m))).toBe(true);
  });
});
