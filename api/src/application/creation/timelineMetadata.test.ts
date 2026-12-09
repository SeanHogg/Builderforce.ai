import { describe, expect, it } from 'vitest';
import { sanitizeStepMetadata, sanitizeTimelineMetadata } from './timelineMetadata';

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
    const reply = sanitizeTimelineMetadata({ composerCommand: { kind: 'reply', jobId: 'j1', reply: { ok: true } } }, 'assistant', human);
    expect(reply.composerCommand).toEqual({ kind: 'reply', jobId: 'j1', reply: { ok: true } });
  });

  it('drops a composerCommand mark on the wrong role or with an unknown kind', () => {
    expect(sanitizeTimelineMetadata({ composerCommand: { kind: 'reply' } }, 'user', human).composerCommand).toBeUndefined();
    expect(sanitizeTimelineMetadata({ composerCommand: { kind: 'evil' } }, 'user', human).composerCommand).toBeUndefined();
    expect(sanitizeTimelineMetadata({ composerCommand: 'x' }, 'user', human).composerCommand).toBeUndefined();
  });
});
