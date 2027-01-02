/**
 * agentReply — `/` composer command rows never reach the addressed agent: they are the person talking to the host, so a chat
 * whose newest rows are only commands has nothing to reply to (no model call, no "newest user turn" that is `/help`).
 */
import { describe, expect, it, vi } from 'vitest';
import * as timelineTail from '../../domain/shared/timelineTail';
import * as advisoryReservation from '../commerce/advisoryReservation';
import * as brainChatGuards from './brainChatGuards';
import { agentReply } from './agentReply';

vi.spyOn(advisoryReservation, 'advisoryChatAdmittedToAiContext').mockResolvedValue(true);
vi.spyOn(brainChatGuards, 'canAccessChat').mockResolvedValue({ id: 5, projectId: 2, origin: null, mode: null } as never);

describe('agentReply', () => {
  it('regression: a chat whose only rows are `/` command rows has nothing to reply to', async () => {
    vi.spyOn(timelineTail, 'readTimelineTail').mockResolvedValueOnce([
      { id: 1, role: 'user', content: '/help', metadata: JSON.stringify({ composerCommand: 'input', jobId: 'j1' }) },
      { id: 2, role: 'assistant', content: 'Commands: /help', metadata: JSON.stringify({ composerCommand: 'reply', jobId: 'j1' }) },
    ] as never);
    const result = await agentReply({} as never, 5, 1, 'user-1', { agentRef: 'a1', agentName: 'Ada' }, { OPENROUTER_API_KEY: 'k' } as never);
    expect(result).toEqual({ error: 'Nothing to reply to' });
  });

  it('regression: a seat that is not one of the built-in agents is refused before anything is answered', async () => {
    vi.spyOn(timelineTail, 'readTimelineTail').mockResolvedValueOnce([{ id: 1, role: 'user', content: '@CFO check it', metadata: null }] as never);
    const result = await agentReply({} as never, 5, 1, 'user-1', { agentRef: 'seat:nowhere', agentName: 'CFO' }, { OPENROUTER_API_KEY: 'k' } as never);
    expect(result).toEqual({ error: 'This is not one of the built-in agents' });
  });
});
