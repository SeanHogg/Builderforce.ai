import { describe, expect, it } from 'vitest';
import { sanitizeClaimedTimelineMetadata, sanitizeStepMetadata, sanitizeTimelineMetadata } from './timelineMetadata';

const human = { userId: 'u1', name: 'Ada' };

describe('sanitizeStepMetadata', () => {
  it('keeps only the allow-listed step keys', () => {
    const step = sanitizeStepMetadata({ kind: 'step', label: 'add_node', durationMs: 12, isError: false, evil: 'x', args: { a: 1 }, result: 'ok' });
    expect(step).toEqual({ kind: 'step', label: 'add_node', durationMs: 12, isError: false, args: { a: 1 }, result: 'ok' });
  });

  it('regression: an args object larger than the cap is capped to truncated JSON, not dropped; a long result string is capped', () => {
    const step = sanitizeStepMetadata({ label: 'x', args: { blob: 'y'.repeat(10_000) }, result: 'r'.repeat(10_000) });
    expect(typeof step?.args).toBe('string');
    expect(step?.args as string).toContain('more chars]');
    expect((step?.args as string).startsWith('{"blob":"yyy')).toBe(true);
    expect((step?.result as string).startsWith('r'.repeat(4096))).toBe(true);
  });

  it('regression: a long string result gets the same "more chars" marker as the object path and sets truncated', () => {
    const step = sanitizeStepMetadata({ label: 'x', result: 'r'.repeat(5000) });
    expect(step?.result).toBe(`${'r'.repeat(4096)}…[904 more chars]`);
    expect(step?.truncated).toBe(true);
    const short = sanitizeStepMetadata({ label: 'x', result: 'r'.repeat(4096) });
    expect(short?.result).toBe('r'.repeat(4096));
    expect(short?.truncated).toBeUndefined();
  });

  it('regression: the ISO string ts of a stepRow survives (so steps are not rendered twice)', () => {
    const ts = '2026-12-08T10:11:12.345Z';
    expect(sanitizeStepMetadata({ kind: 'step', label: 'x', ts })?.ts).toBe(ts);
    expect(sanitizeStepMetadata({ label: 'x', ts: 'z'.repeat(200) })?.ts).toHaveLength(64);
    expect(sanitizeStepMetadata({ label: 'x', ts: 5 })?.ts).toBeUndefined();
  });

  it('returns null for a non-object or an empty step', () => {
    expect(sanitizeStepMetadata('nope')).toBeNull();
    expect(sanitizeStepMetadata([])).toBeNull();
    expect(sanitizeStepMetadata({ evil: 1 })).toBeNull();
  });
});

describe('sanitizeClaimedTimelineMetadata', () => {
  it('regression: a claimed command row keeps its sanitized composerCommand mark (and authoredBy) instead of only authoredBy', () => {
    const meta = sanitizeClaimedTimelineMetadata({
      authoredBy: { kind: 'agent', ref: 'a1', name: 'A' },
      composerCommand: { kind: 'reply', jobId: 'j1', reply: { kind: 'text', tone: 'info', lines: ['ok'], junk: 1 }, evil: 1 },
      scope: 'x',
    }, 'assistant');
    expect(meta).toEqual({
      authoredBy: { kind: 'agent', ref: 'a1', name: 'A' },
      composerCommand: { kind: 'reply', jobId: 'j1', reply: { kind: 'text', tone: 'info', lines: ['ok'] } },
    });
  });

  it('drops a command mark the role may not write', () => {
    expect(sanitizeClaimedTimelineMetadata({ composerCommand: { kind: 'reply' } }, 'user')).toEqual({});
  });
});

describe('sanitizeTimelineMetadata', () => {
  it('regression: a canvas step row keeps its bounded metadata.step on the server board', () => {
    const meta = sanitizeTimelineMetadata({ scope: 'board', step: { kind: 'step', label: 'add_node', category: 'tool', ts: '2026-12-08T10:11:12.345Z', junk: 1 } }, 'system', human);
    expect(meta.step).toEqual({ kind: 'step', label: 'add_node', category: 'tool', ts: '2026-12-08T10:11:12.345Z' });
  });

  it('does not let a person message carry a step', () => {
    expect(sanitizeTimelineMetadata({ step: { label: 'x' } }, 'user', human).step).toBeUndefined();
  });

  it('regression: a canvas command line and its reply keep their composerCommand mark on the server board', () => {
    const input = sanitizeTimelineMetadata({ composerCommand: { kind: 'input', jobId: 'j1', junk: 1 } }, 'user', human);
    expect(input.composerCommand).toEqual({ kind: 'input', jobId: 'j1' });
    const reply = sanitizeTimelineMetadata({ composerCommand: { kind: 'reply', jobId: 'j1', reply: { kind: 'text', tone: 'info', lines: ['Added'] } } }, 'assistant', human);
    expect(reply.composerCommand).toEqual({ kind: 'reply', jobId: 'j1', reply: { kind: 'text', tone: 'info', lines: ['Added'] } });
  });

  const mark = (reply: unknown) => sanitizeTimelineMetadata({ composerCommand: { kind: 'reply', jobId: 'j1', reply } }, 'assistant', human).composerCommand as Record<string, unknown>;

  it('regression: a planted reply outside the allow-listed shape is stripped (the mark stays, the reply goes)', () => {
    for (const planted of [
      { ok: true }, 'str', { kind: 'text', tone: 'loud', lines: ['x'] }, { kind: 'text', tone: 'info', lines: 'x' },
      { kind: 'text', tone: 'info', lines: [1] }, { kind: 'text', tone: 'info', lines: ['x'], link: 'javascript:alert(1)' },
      { kind: 'text', tone: 'info', lines: ['x'], actions: [{ label: 'a', command: 'rm -rf /' }] },
      { kind: 'text', tone: 'info', lines: ['x'], actions: [{ label: 'a', command: '/Launch' }] },
      { kind: 'text', tone: 'info', lines: ['x'], actions: [{ label: 1, command: '/launch' }] },
      { kind: 'text', tone: 'info', lines: Array.from({ length: 51 }, () => 'x') },
      { kind: 'evil', lines: ['x'] },
    ]) expect(mark(planted)).toEqual({ kind: 'reply', jobId: 'j1' });
  });

  it('regression: a text reply keeps only its allow-listed keys; a good link and follow-up are kept', () => {
    const kept = mark({ kind: 'text', tone: 'error', lines: ['a', 'b'], link: 'https://x.test/p', actions: [{ label: 'Open', command: '/launch external', evil: 1 }], junk: { deep: 1 } });
    expect(kept.reply).toEqual({ kind: 'text', tone: 'error', lines: ['a', 'b'], link: 'https://x.test/p', actions: [{ label: 'Open', command: '/launch external' }] });
  });

  it('regression: a help reply drops its stored help model (the client re-derives it from its live registry)', () => {
    expect(mark({ kind: 'help', lines: ['Commands'], help: { entries: [{ id: 'x', evil: '<script>' }] } }).reply).toEqual({ kind: 'help', lines: ['Commands'] });
  });

  it('regression: an oversized reply is DROPPED, never stored as a truncated string', () => {
    const big = Array.from({ length: 50 }, () => 'y'.repeat(1000));
    const stored = mark({ kind: 'text', tone: 'info', lines: big });
    expect(stored).toEqual({ kind: 'reply', jobId: 'j1' });
    expect(typeof stored.reply).not.toBe('string');
  });

  it('drops a composerCommand mark on the wrong role or with an unknown kind', () => {
    expect(sanitizeTimelineMetadata({ composerCommand: { kind: 'reply' } }, 'user', human).composerCommand).toBeUndefined();
    expect(sanitizeTimelineMetadata({ composerCommand: { kind: 'evil' } }, 'user', human).composerCommand).toBeUndefined();
    expect(sanitizeTimelineMetadata({ composerCommand: 'x' }, 'user', human).composerCommand).toBeUndefined();
  });
});
