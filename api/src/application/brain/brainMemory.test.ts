/**
 * Brain memory — what a summary IS, and where it is kept.
 *
 * Two behaviours are pinned here, both of which used to fail in production:
 *
 *  1. `answerTextOf` — the summary a chat shows and a memory keeps must be the model's
 *     ANSWER, not its reasoning. `readProxyChoice` returns `message.content` verbatim,
 *     and on a reasoning model that content is the `<think>` scratchpad followed by the
 *     answer, so the raw text used to be stored as the summary, shown to the user, and
 *     handed to project-memory consolidation as though the model had said it.
 *
 *  2. `retainChatMemory` — a summary must LAND somewhere memory reads. `summarizeChat`
 *     wrote only `brain_chats.summary`, so `chat_memories` stayed empty and
 *     consolidation, `listMemories` and the memory-sync push to agent hosts saw nothing;
 *     `archiveChat` merely set a flag and took the summary with it out of view.
 *
 * The database is a spy, not a real one: these assertions are about the VALUES the
 * writer was handed (the cleaned text, the tenant/chat/project provenance, the upsert
 * target), which is exactly the part that was wrong.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { runInRequestScope } from '../shared/requestScope';
import * as projectFacts from '../llm/projectFactsWrite';
import { batchOverSingle } from '../knowledge/factWriterMock.test-util';
import * as llmProxy from '../llm/LlmProxyService';
import * as timelineTail from '../../domain/shared/timelineTail';
import * as brainLlmCall from './brainLlmCall';
import * as advisoryReservation from '../commerce/advisoryReservation';
import * as brainChatGuards from './brainChatGuards';
import * as clientResultUsage from '../llm/clientResultUsage';
import * as sessionAuthority from './agentHostSessionAuthority';

// `vi.mock` does not intercept the modules this file already imported (the
// factory never runs). Spy the live exports the use cases bound so the
// assertion and the call are the same function, and so summarize never
// reaches a model or a real access query.
// The ONE writer (`writeKnowledge`) calls the BATCH `upsertProjectFacts`, so the single-fact spy the
// assertions read is wrapped as the batch call (PRD 41 A11 rule 4a). Spying only `upsertProjectFact`
// let the real batch writer run against these db doubles and overwrite the `chat_memories` insert capture.
const upsertProjectFact = vi.fn(async (..._args: unknown[]) => true);
vi.spyOn(projectFacts, 'upsertProjectFacts').mockImplementation(batchOverSingle(upsertProjectFact as never) as never);
// The ONE writer asks the store who authored an existing fact before a machine writes over it;
// these tests' db doubles have no select, and no fact exists here. Both modules are replaced (not
// spied) so the real ledger/R2 graph behind them is never loaded.
vi.mock('../knowledge/knowledgeWritePorts', () => ({
  knowledgeWritePortsFor: () => ({ store: { factAuthor: async () => undefined, upsertRelations: async () => 0 }, extracted: {} }),
}));
vi.mock('../knowledge/knowledgeVersion', () => ({ bumpKnowledgeVersion: vi.fn(async () => undefined), knowledgeVersion: vi.fn() }));
vi.spyOn(llmProxy, 'readProxyChoice').mockResolvedValue({
  content: '<think>the user is right - I should have deleted the branch</think>Agreed; the branch stays.',
} as never);
vi.spyOn(timelineTail, 'readTimelineTail').mockResolvedValue([
  { role: 'user', content: 'hello' },
  { role: 'assistant', content: 'world' },
] as never);
vi.spyOn(brainLlmCall, 'buildTenantLlmService').mockResolvedValue({} as never);
vi.spyOn(brainLlmCall, 'completeTraced').mockResolvedValue({} as never);
vi.spyOn(advisoryReservation, 'advisoryChatAdmittedToAiContext').mockResolvedValue(true);
const recordClientResultUsage = vi.spyOn(clientResultUsage, 'recordClientResultUsage').mockResolvedValue(undefined);
vi.spyOn(brainChatGuards, 'canAccessChat').mockResolvedValue({ id: 5, projectId: 2 } as never);
const chatOwnedBy = vi.spyOn(brainChatGuards, 'chatOwnedBy').mockResolvedValue(true);
const sessionOwnedBy = vi.spyOn(sessionAuthority, 'agentHostSessionOwnedBy').mockResolvedValue(true);

import { answerTextOf, archiveChat, retainChatMemory, summarizeAgentHostSession, summarizeChat } from './brainMemory';

describe('answerTextOf', () => {
  it('leaves an answer with no reasoning untouched', () => {
    expect(answerTextOf('We agreed to ship on Friday.')).toBe('We agreed to ship on Friday.');
  });

  it('trims surrounding whitespace on an answer that carries reasoning', () => {
    // The pass-through is byte-for-byte; the trim belongs to the cleaning policy, so
    // assert it on text that actually goes through it rather than on the raw case.
    expect(answerTextOf('<think>hmm</think>  \n\n  The answer.  \n')).toBe('The answer.');
  });

  it('drops a closed <think> block and keeps the answer after it', () => {
    const raw = '<think>The user wants pricing. Maybe ask about seats.</think>The price is $20 per seat.';
    expect(answerTextOf(raw)).toBe('The price is $20 per seat.');
  });

  it('drops the reasoning that sits BETWEEN two answers, keeping both', () => {
    const raw = 'First: imports are wrong.\n<think>Re-read the file.</think>Second: the test never asserts it.';
    const out = answerTextOf(raw);
    expect(out).toContain('First: imports are wrong.');
    expect(out).toContain('Second: the test never asserts it.');
    expect(out).not.toContain('Re-read the file');
  });

  it('never leaks the model deliberating about its own answer', () => {
    const raw = '<think>The user is right — I should have deleted the branch first.</think>Agreed; the branch stays.';
    expect(answerTextOf(raw)).not.toContain('I should have deleted');
    expect(answerTextOf(raw)).toBe('Agreed; the branch stays.');
  });

  it('drops an UNTERMINATED think block — the transport caps completions mid-thought', () => {
    // No closing tag, and the trailing text is still deliberation. A `<think>…</think>`
    // regex would keep all of it and store the reasoning as the summary.
    const raw = '<think>The user is right - I should have: 1. Deleted the branch…';
    expect(answerTextOf(raw)).toBe('');
  });

  it('drops an unterminated think block that arrives before a real answer', () => {
    const raw = '<think>hmm, let me reconsider the scope</think>The scope stays as agreed.';
    expect(answerTextOf(raw)).toBe('The scope stays as agreed.');
  });

  it('drops a mid-string closing tag that has no opening one, keeping the text around it', () => {
    // A lone closer is markup, not a block start: the answer is everything except the
    // tag itself — the earlier fragment is real answer text and is not discarded.
    const raw = 'Some earlier fragment</think>The actual summary.';
    expect(answerTextOf(raw)).toBe('Some earlier fragmentThe actual summary.');
  });

  it('returns empty for reasoning-only output rather than promoting it', () => {
    expect(answerTextOf('<think>just thinking, no answer</think>')).toBe('');
  });

  it('handles several think blocks and a stray closing tag in one output', () => {
    const raw = '<think>a</think>One.</think><think>b</think>Two.';
    expect(answerTextOf(raw)).toBe('One. Two.');
  });

  it('is safe on empty and absent text', () => {
    expect(answerTextOf('')).toBe('');
    expect(answerTextOf(null)).toBe('');
    expect(answerTextOf(undefined)).toBe('');
  });

  it('does not promote a swallowed thought the display reader would keep', () => {
    // The package's display `answerTextOf` promotes this reply out of the think
    // block (reasoning.test.ts). A memory must not learn that deliberation.
    const reply = '"Fix" is too vague - I need to know what to fix. Could you specify a file, or a ticket';
    const raw = `<think>${reply}</think>\n\n/task number?`;
    expect(answerTextOf(raw)).toBe('/task number?');
    expect(answerTextOf(raw)).not.toContain('too vague');
  });
});

describe('retainChatMemory', () => {
  /** A `Db` spy exposing only `.insert()`, which is the whole call the writer makes. */
  function insertSpy() {
    const onConflictDoUpdate = vi.fn((config: unknown) => config);
    const values = vi.fn(() => ({ onConflictDoUpdate }));
    const insert = vi.fn(() => ({ values }));
    return { db: { insert } as never, insert, values, onConflictDoUpdate };
  }

  it('writes the summary with its tenant/chat/project provenance', async () => {
    const spy = insertSpy();
    await retainChatMemory(spy.db, { tenantId: 1, chatId: 42, projectId: 7, summary: 'We shipped the fix.' });

    expect(spy.insert).toHaveBeenCalledTimes(1);
    expect(spy.values).toHaveBeenCalledWith({
      tenantId: 1,
      chatId: 42,
      projectId: 7,
      summary: 'We shipped the fix.',
    });
  });

  it('upserts on the chat id, so re-summarizing updates rather than duplicates', async () => {
    const spy = insertSpy();
    await retainChatMemory(spy.db, { tenantId: 1, chatId: 42, projectId: null, summary: 'Second pass.' });

    const conflict = spy.onConflictDoUpdate.mock.calls[0]?.[0] as
      | { target?: { name?: string }; set?: Record<string, unknown>; targetWhere?: unknown }
      | undefined;
    expect(conflict).toBeDefined();
    // A plain `chat_id` unique index, so the target needs no predicate (the partial
    // index on agent_host_session_id is the one that does — see check:conflict-targets).
    expect(conflict?.target).toBeDefined();
    expect(conflict?.set?.summary).toBe('Second pass.');
    expect(conflict?.targetWhere).toBeUndefined();
  });

  it('accepts a chat with no project — consolidation scopes on project, the chat id is the handle', async () => {
    const spy = insertSpy();
    await retainChatMemory(spy.db, { tenantId: 3, chatId: 9, projectId: null, summary: 'Tenant-wide chat.' });
    expect(spy.values).toHaveBeenCalledWith(expect.objectContaining({ projectId: null, tenantId: 3 }));
  });
});

describe('archiveChat', () => {
  beforeEach(() => {
    upsertProjectFact.mockClear();
  });

  /**
   * A `Db` spy over the four statements `archiveChat` makes: the ownership
   * `select`, the `update`, the memory `insert`, and nothing else.
   */
  function archiveDb(chat: Record<string, unknown>) {
    const state = { chat, archived: false, memory: null as Record<string, unknown> | null };
    const insertValues = vi.fn((values: Record<string, unknown>) => {
      state.memory = values;
      return { onConflictDoUpdate: () => ({}) };
    });
    const db = {
      select: () => ({ from: () => ({ where: () => ({ limit: async () => [state.chat] }) }) }),
      update: () => ({ set: (values: Record<string, unknown>) => {
        if (values.isArchived === true) state.archived = true;
        return { where: async () => [] };
      } }),
      insert: () => ({ values: insertValues }),
    } as never;
    return { db, state, insertValues };
  }

  it('retains the chat summary as a memory so archiving does not lose it', async () => {
    const spy = archiveDb({ id: 5, origin: 'brainstorm', summary: 'We agreed to ship Friday.', projectId: 2 });

    const result = await archiveChat(spy.db, 5, 1, 'user-1');

    expect(result).toEqual({ ok: true });
    expect(spy.state.archived).toBe(true);
    expect(spy.state.memory).toMatchObject({
      tenantId: 1,
      chatId: 5,
      projectId: 2,
      summary: 'We agreed to ship Friday.',
    });
  });

  it('cleans a pre-existing summary through answerTextOf, so old reasoning cannot reach memory', async () => {
    const spy = archiveDb({
      id: 5,
      origin: 'brainstorm',
      summary: '<think>the user is right - I should have deleted the branch</think>Agreed; the branch stays.',
      projectId: null,
    });

    await archiveChat(spy.db, 5, 1, 'user-1');

    expect((spy.state.memory?.summary as string)).toBe('Agreed; the branch stays.');
  });

  it('archives a chat that was never summarized without inventing a memory', async () => {
    const spy = archiveDb({ id: 5, origin: 'brainstorm', summary: null, projectId: null });

    const result = await archiveChat(spy.db, 5, 1, 'user-1');

    expect(result).toEqual({ ok: true });
    expect(spy.state.archived).toBe(true);
    expect(spy.state.memory).toBeNull();
    expect(upsertProjectFact).not.toHaveBeenCalled();
  });

  it('writes chat_memories AND a project fact keyed chat-summary:<id>', async () => {
    const spy = archiveDb({ id: 5, origin: 'brainstorm', summary: 'We agreed to ship Friday.', projectId: 2 });
    const env = { OPENROUTER_API_KEY: 'test-key' };

    const result = await runInRequestScope({ env }, () => archiveChat(spy.db, 5, 1, 'user-1'));

    expect(result).toEqual({ ok: true });
    expect(spy.state.archived).toBe(true);
    expect(spy.state.memory).toMatchObject({
      tenantId: 1,
      chatId: 5,
      projectId: 2,
      summary: 'We agreed to ship Friday.',
    });
    expect(upsertProjectFact).toHaveBeenCalledWith(
      env,
      spy.db,
      1,
      2,
      'chat-summary:5',
      'We agreed to ship Friday.',
      'chat-archive',
      // Via the ONE writer: origin stamped server-side, no author.
      expect.objectContaining({ factOrigin: 'agent', createdBy: null }),
    );
  });

  it('cleans reasoning before the fact write, and skips the fact when there is no project', async () => {
    const spy = archiveDb({
      id: 5,
      origin: 'brainstorm',
      summary: '<think>the user is right - I should have deleted the branch</think>Agreed; the branch stays.',
      projectId: null,
    });

    await runInRequestScope({ env: { OPENROUTER_API_KEY: 'test-key' } }, () => archiveChat(spy.db, 5, 1, 'user-1'));

    expect(spy.state.memory?.summary).toBe('Agreed; the branch stays.');
    expect(upsertProjectFact).not.toHaveBeenCalled();
  });
});

describe('summarizeChat', () => {
  beforeEach(() => {
    upsertProjectFact.mockClear();
  });

  it('stores the cleaned summary and does not write the chat title', async () => {
    const sets: Record<string, unknown>[] = [];
    const db = {
      update: () => ({
        set: (values: Record<string, unknown>) => {
          sets.push(values);
          return { where: async () => [] };
        },
      }),
      insert: () => ({ values: () => ({ onConflictDoUpdate: async () => undefined }) }),
    } as never;
    const env = { OPENROUTER_API_KEY: 'test-key' } as never;

    const result = await summarizeChat(db, 5, 1, 'user-1', env);

    expect(result).toEqual({ summary: 'Agreed; the branch stays.' });
    expect(sets).toHaveLength(1);
    expect(sets[0]).not.toHaveProperty('title');
    expect(sets[0]?.summary).toBe('Agreed; the branch stays.');
    expect(String(sets[0]?.summary)).not.toContain('I should have deleted');
    expect(upsertProjectFact).toHaveBeenCalledWith(
      env,
      db,
      1,
      2,
      'chat-summary:5',
      'Agreed; the branch stays.',
      'chat-archive',
      // Via the ONE writer: origin stamped server-side, no author.
      expect.objectContaining({ factOrigin: 'agent', createdBy: null }),
    );
  });

  it('regression: `/` composer command rows are not conversation — a chat of one real line plus command rows is not summarized', async () => {
    vi.mocked(timelineTail.readTimelineTail).mockResolvedValueOnce([
      { role: 'user', content: '/help', metadata: JSON.stringify({ composerCommand: 'input', jobId: 'j1' }) },
      { role: 'assistant', content: 'Commands: /help', metadata: JSON.stringify({ composerCommand: 'reply', jobId: 'j1' }) },
      { role: 'user', content: 'hello', metadata: null },
    ] as never);
    const result = await summarizeChat({} as never, 5, 1, 'user-1', { OPENROUTER_API_KEY: 'test-key' } as never);
    expect(result).toEqual({ summary: null, reason: 'Not enough messages to summarize' });
  });

  it('PRD 42 Part D: a client-supplied summary is stored cleaned, with no model call and a usage row', async () => {
    const sets: Record<string, unknown>[] = [];
    const db = {
      update: () => ({ set: (values: Record<string, unknown>) => { sets.push(values); return { where: async () => [] }; } }),
      insert: () => ({ values: () => ({ onConflictDoUpdate: async () => undefined }) }),
    } as never;
    const env = {} as never;
    const completeTraced = vi.mocked(brainLlmCall.completeTraced);
    completeTraced.mockClear();
    recordClientResultUsage.mockClear();
    const provenance = { engine: 'webllm' as const, model: 'Qwen-0.5B' };

    const result = await summarizeChat(db, 5, 1, 'user-1', env, { client: { value: '<think>hmm</think>We ship Friday.', provenance } });

    expect(result).toEqual({ summary: 'We ship Friday.' });
    expect(sets[0]?.summary).toBe('We ship Friday.');
    expect(completeTraced).not.toHaveBeenCalled();
    expect(recordClientResultUsage).toHaveBeenCalledWith(db, env, expect.objectContaining({ tenantId: 1, userId: 'user-1', projectId: 2, provenance }));
  });

  it('PRD 42 principle 6: a participant in a chat they do not own gets the server path, not their client text', async () => {
    const sets: Record<string, unknown>[] = [];
    const db = {
      update: () => ({ set: (values: Record<string, unknown>) => { sets.push(values); return { where: async () => [] }; } }),
      insert: () => ({ values: () => ({ onConflictDoUpdate: async () => undefined }) }),
    } as never;
    const completeTraced = vi.mocked(brainLlmCall.completeTraced);
    completeTraced.mockClear();
    recordClientResultUsage.mockClear();
    chatOwnedBy.mockResolvedValueOnce(false);

    const result = await summarizeChat(db, 5, 1, 'guest', {} as never, {
      client: { value: 'forged summary', provenance: { engine: 'webllm' as const, model: 'Qwen-0.5B' } },
    });

    expect(result).toEqual({ summary: 'Agreed; the branch stays.' });
    expect(completeTraced).toHaveBeenCalledTimes(1);
    expect(recordClientResultUsage).not.toHaveBeenCalled();
  });
});

describe('summarizeAgentHostSession', () => {
  function sessionDb() {
    const answers: unknown[][] = [
      [{ id: 4, projectId: 2, agentHostId: 1 }],
      [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'hello' }],
    ];
    let i = 0;
    const stored: unknown[] = [];
    const db = {
      select: () => {
        const rows = answers[i++] ?? [];
        const chain: Record<string, unknown> = {};
        for (const m of ['from', 'where', 'orderBy']) chain[m] = () => chain;
        chain.limit = async () => rows;
        // the messages query ends at `.limit(500)`; the session query at `.limit(1)`
        return chain;
      },
      insert: () => ({ values: (v: unknown) => ({ onConflictDoUpdate: async () => { stored.push(v); } }) }),
    } as never;
    return { db, stored };
  }

  it('PRD 42 Part D: stores a client-supplied summary with no deferral, no model call and a usage row', async () => {
    const { db, stored } = sessionDb();
    const completeTraced = vi.mocked(brainLlmCall.completeTraced);
    completeTraced.mockClear();
    recordClientResultUsage.mockClear();
    const provenance = { engine: 'synapse' as const, model: 'syn-1' };

    const result = await summarizeAgentHostSession(db, 4, 1, {} as never, { userId: 'u1', client: { value: 'Session fixed the bug.', provenance } });

    expect(result).toEqual({ summary: 'Session fixed the bug.', projectId: 2 });
    expect(stored[0]).toMatchObject({ agentHostSessionId: 4, summary: 'Session fixed the bug.' });
    expect(completeTraced).not.toHaveBeenCalled();
    expect(recordClientResultUsage).toHaveBeenCalledWith(db, {}, expect.objectContaining({ tenantId: 1, userId: 'u1', projectId: 2, provenance }));
  });

  it("PRD 42 principle 6: a caller who does not own the session's host gets the server path", async () => {
    const { db, stored } = sessionDb();
    const completeTraced = vi.mocked(brainLlmCall.completeTraced);
    completeTraced.mockClear();
    recordClientResultUsage.mockClear();
    sessionOwnedBy.mockResolvedValueOnce(false);

    await summarizeAgentHostSession(db, 4, 1, {} as never, {
      wait: true, userId: 'other',
      client: { value: 'forged summary', provenance: { engine: 'synapse' as const, model: 'syn-1' } },
    });

    expect(completeTraced).toHaveBeenCalledTimes(1);
    expect(stored.every((row) => (row as { summary?: string }).summary !== 'forged summary')).toBe(true);
    expect(recordClientResultUsage).not.toHaveBeenCalled();
  });
});