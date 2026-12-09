import { describe, expect, it } from 'vitest';
import { sanitizeBrainMessageMetadata, sanitizeComposerCommand } from './composerCommandMark';
import { MAX_ACTION_LABEL_CHARS, sanitizeComposerReply } from './composerReplySanitizer';

const text = { kind: 'text', tone: 'info', lines: ['Added'] };
const parse = (s: string | null | undefined) => JSON.parse(s as string) as Record<string, unknown>;

describe('sanitizeBrainMessageMetadata', () => {
  it('regression: the flat Brain mark is kept for its role, with a capped jobId and a sanitized reply', () => {
    const input = parse(sanitizeBrainMessageMetadata(JSON.stringify({ composerCommand: 'input', jobId: 'j'.repeat(200), authoredBy: { kind: 'human' } }), 'user'));
    expect(input.composerCommand).toBe('input');
    expect((input.jobId as string).length).toBe(64);
    expect(input.authoredBy).toEqual({ kind: 'human' });
    const reply = parse(sanitizeBrainMessageMetadata(JSON.stringify({ composerCommand: 'reply', jobId: 'j1', reply: { ...text, junk: 1 } }), 'assistant'));
    expect(reply).toEqual({ composerCommand: 'reply', jobId: 'j1', reply: text });
  });

  it('regression: the mark is role-gated (input only user, reply only assistant) and its siblings go with it', () => {
    expect(parse(sanitizeBrainMessageMetadata(JSON.stringify({ composerCommand: 'reply', jobId: 'j', reply: text, keep: 1 }), 'user'))).toEqual({ keep: 1 });
    expect(parse(sanitizeBrainMessageMetadata(JSON.stringify({ composerCommand: 'input', jobId: 'j' }), 'assistant'))).toEqual({});
    expect(parse(sanitizeBrainMessageMetadata(JSON.stringify({ composerCommand: 'evil' }), 'user'))).toEqual({});
  });

  it('regression: a planted or oversized reply is dropped, the mark stays', () => {
    const planted = parse(sanitizeBrainMessageMetadata(JSON.stringify({ composerCommand: 'reply', jobId: 'j', reply: { kind: 'text', tone: 'info', lines: ['x'], link: 'javascript:1' } }), 'assistant'));
    expect(planted).toEqual({ composerCommand: 'reply', jobId: 'j' });
    const big = Array.from({ length: 50 }, () => 'y'.repeat(1000));
    expect(parse(sanitizeBrainMessageMetadata(JSON.stringify({ composerCommand: 'reply', reply: { ...text, lines: big } }), 'assistant')).reply).toBeUndefined();
  });

  it('sanitizes a nested mark too and leaves metadata without the key untouched', () => {
    expect(parse(sanitizeBrainMessageMetadata(JSON.stringify({ composerCommand: { kind: 'input', jobId: 'j', x: 1 } }), 'user'))).toEqual({ composerCommand: { kind: 'input', jobId: 'j' } });
    const plain = JSON.stringify({ feedback: 'up' });
    expect(sanitizeBrainMessageMetadata(plain, 'assistant')).toBe(plain);
    expect(sanitizeBrainMessageMetadata(null, 'user')).toBeNull();
    expect(sanitizeBrainMessageMetadata('composerCommand not json', 'user')).toBe('composerCommand not json');
  });
});

describe('sanitizeComposerCommand', () => {
  it('keeps the nested board mark for its role only', () => {
    expect(sanitizeComposerCommand({ kind: 'input', jobId: 'j' }, 'user')).toEqual({ composerCommand: { kind: 'input', jobId: 'j' } });
    expect(sanitizeComposerCommand({ kind: 'input' }, 'assistant')).toEqual({});
  });
});

describe('sanitizeComposerReply action labels', () => {
  it('regression: a label is stripped of control characters and capped, not rejected', () => {
    const reply = sanitizeComposerReply({ kind: 'text', tone: 'info', lines: ['x'], actions: [{ label: `Open\n\u0007${'a'.repeat(500)}`, command: '/launch' }] }) as { actions: Array<{ label: string; command: string }> };
    expect(reply.actions[0]?.label).not.toMatch(/[\u0000-\u001f]/);
    expect(reply.actions[0]?.label.length).toBeLessThanOrEqual(MAX_ACTION_LABEL_CHARS);
    expect(reply.actions[0]?.command).toBe('/launch');
  });
});
