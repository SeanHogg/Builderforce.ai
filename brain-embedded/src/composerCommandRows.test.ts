import { describe, expect, it } from 'vitest';
import {
  COMPOSER_COMMAND_META_KEY,
  composerCommandMetadata,
  isComposerCommandMessage,
  parseComposerCommandRow,
} from './composerCommandRows';
import { isModelReply } from './modelReply';
import { transcriptSeedOf } from './transcriptSeed';
import { unansweredTurnIndex } from './userTurnRuns';
import type { BrainMessage } from './types';

const row = (id: number, role: string, content: string, metadata: string | null = null): BrainMessage =>
  ({ id, role, content, metadata, seq: id, createdAt: '' });

const REPLY = { kind: 'text', tone: 'info', lines: ['Started app'], link: 'https://127.0.0.1:1/#t' };

describe('composerCommandMetadata / parseComposerCommandRow', () => {
  it('round-trips the kind, the job and the structured reply', () => {
    const parsed = parseComposerCommandRow({ metadata: composerCommandMetadata({ kind: 'reply', jobId: 'j1', reply: REPLY }) });
    expect(parsed).toEqual({ kind: 'reply', jobId: 'j1', reply: REPLY });
  });

  it('reads an ordinary or unreadable row as not a command', () => {
    expect(parseComposerCommandRow({ metadata: null })).toBeNull();
    expect(parseComposerCommandRow({ metadata: '{"injected":true}' })).toBeNull();
    expect(parseComposerCommandRow({ metadata: `{not json ${COMPOSER_COMMAND_META_KEY}` })).toBeNull();
    expect(parseComposerCommandRow({ metadata: `{"${COMPOSER_COMMAND_META_KEY}":"other"}` })).toBeNull();
  });
});

describe('regression: a persisted command entry is never model input', () => {
  const input = row(2, 'user', '/launch', composerCommandMetadata({ kind: 'input', jobId: 'j1' }));
  const reply = row(3, 'assistant', 'Started app', composerCommandMetadata({ kind: 'reply', jobId: 'j1', reply: REPLY }));
  const history = [row(1, 'user', 'hello'), row(4, 'assistant', 'hi there'), input, reply, row(5, 'user', 'and now?')];

  it('the transcript seed carries only the real turns', () => {
    const { messages, ids } = transcriptSeedOf(history);
    expect(messages.map((m) => m.content)).toEqual(['hello', 'hi there', 'and now?']);
    expect(ids).toEqual([1, 4, 5]);
    expect(JSON.stringify(messages)).not.toContain('/launch');
  });

  it('a command reply is not something the model said', () => {
    expect(isComposerCommandMessage(reply)).toBe(true);
    expect(isModelReply(reply)).toBe(false);
    expect(isModelReply(row(4, 'assistant', 'hi there'))).toBe(true);
  });

  it('a trailing command is not an unanswered turn that Resume would run', () => {
    expect(unansweredTurnIndex([row(1, 'user', 'hello'), row(2, 'assistant', 'hi'), input])).toBe(-1);
    expect(unansweredTurnIndex([row(1, 'user', 'do the thing'), input, reply])).toBe(0);
  });
});
