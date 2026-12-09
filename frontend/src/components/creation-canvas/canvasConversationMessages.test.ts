import { describe, expect, it, vi } from 'vitest';

const { recorded, recordedFailure } = vi.hoisted(() => {
  const recorded = vi.fn();
  return { recorded, recordedFailure: vi.fn((what: string, fallback: unknown) => (caught: unknown) => { recorded(what, caught); return fallback; }) };
});
vi.mock('@/lib/reportError', () => ({ recordedFailure }));
import { isComposerCommandMessage, isStepMessage, parseComposerCommandRow, parseStepMessage } from '@seanhogg/builderforce-brain-embedded';
import { canvasRowMetadata, canvasTimelineAsBrainMessages } from './canvasConversationMessages';

describe('canvasTimelineAsBrainMessages', () => {
  it('maps timeline rows to transcript messages in order, id = position', () => {
    const out = canvasTimelineAsBrainMessages([
      { clientMessageId: 'a', messageRole: 'user', body: 'hi', createdAt: '2026-01-01T00:00:00Z' },
      { clientMessageId: 'b', messageRole: 'assistant', body: 'hello', createdAt: '2026-01-01T00:00:01Z', metadata: { authoredBy: { kind: 'brain', ref: 'brain', name: 'Brain' } } },
    ]);
    expect(out.map((m) => [m.id, m.role, m.content, m.seq])).toEqual([[1, 'user', 'hi', 1], [2, 'assistant', 'hello', 2]]);
    // Changed: a row's metadata now also carries its stable clientMessageId (the rating key).
    expect(JSON.parse(out[1]!.metadata!)).toEqual({ authoredBy: { kind: 'brain', ref: 'brain', name: 'Brain' }, clientMessageId: 'b' });
  });

  it('regression: a reply carries its stable clientMessageId, model, tools and this viewer\'s thumb, so a rating never rides its position', () => {
    const rows = [
      { clientMessageId: 'u1', messageRole: 'user' as const, body: 'hi', createdAt: 't' },
      { clientMessageId: 'r1', messageRole: 'assistant' as const, body: 'done', createdAt: 't', metadata: { model: 'm-1', tools: ['canvas_add', 'canvas_link'] } },
    ];
    const [, reply] = canvasTimelineAsBrainMessages(rows, { r1: 'down' });
    expect(canvasRowMetadata(reply)).toEqual({ clientMessageId: 'r1', ratedModel: 'm-1', ratedTools: ['canvas_add', 'canvas_link'], feedback: 'down' });
    // Insert a row ahead of it: the id (position) moves, the key does not.
    const shifted = canvasTimelineAsBrainMessages([{ clientMessageId: 'x', messageRole: 'system' as const, body: 'n', createdAt: 't' }, ...rows], { r1: 'down' });
    expect(shifted[2]!.id).toBe(3);
    expect(canvasRowMetadata(shifted[2])?.clientMessageId).toBe('r1');
  });

  it('regression: a persisted `/` command row becomes the shared command message (the one renderer draws it, and isComposerCommandMessage keeps it from a model)', () => {
    const out = canvasTimelineAsBrainMessages([
      { clientMessageId: 'a', messageRole: 'user', body: '/help', createdAt: 't', metadata: { composerCommand: { kind: 'input', jobId: 'j1' } } },
      { clientMessageId: 'b', messageRole: 'assistant', body: 'Commands', createdAt: 't', metadata: { composerCommand: { kind: 'reply', jobId: 'j1', reply: { kind: 'text', lines: ['Commands'] } } } },
    ]);
    expect(out.map((m) => m.role)).toEqual(['user', 'assistant']);
    expect(parseComposerCommandRow(out[0]!)).toEqual({ kind: 'input', jobId: 'j1' });
    expect(parseComposerCommandRow(out[1]!)).toMatchObject({ kind: 'reply', jobId: 'j1', reply: { kind: 'text' } });
    expect(isComposerCommandMessage(out[0]!)).toBe(true);
  });

  it('canvasRowMetadata reads nothing from a row without metadata, or from unreadable metadata (reported, not thrown)', () => {
    recorded.mockClear();
    expect(canvasRowMetadata(undefined)).toBeNull();
    expect(canvasRowMetadata({ metadata: null })).toBeNull();
    expect(canvasRowMetadata({ metadata: JSON.stringify({ authoredBy: {} }) })).toBeNull();
    expect(canvasRowMetadata({ metadata: '{nope' })).toBeNull();
    // Reported through the durable seam, not only written to the console.
    expect(recorded).toHaveBeenCalledTimes(1);
    expect(recorded.mock.calls[0][0]).toMatch(/canvas transcript row/);
  });

  it('regression: a persisted execution step row becomes the shared step message (so the one timeline groups and hides it)', () => {
    const step = { kind: 'step', category: 'tool', label: 'canvas_add', args: { title: 'Box' }, result: 'ok', ts: '2026-01-01T00:00:01Z' };
    const [, row] = canvasTimelineAsBrainMessages([
      { clientMessageId: 'a', messageRole: 'user', body: 'hi', createdAt: 't' },
      { clientMessageId: 'b', messageRole: 'system', body: 'canvas_add', createdAt: '2026-01-01T00:00:01Z', metadata: { step } },
    ]);
    expect(isStepMessage(row!)).toBe(true);
    expect(parseStepMessage(row!.metadata)?.step).toMatchObject({ category: 'tool', label: 'canvas_add' });
  });

  it('turns a failed turn into an error step, not a reply bubble', () => {
    const [row] = canvasTimelineAsBrainMessages([
      { clientMessageId: 'a', messageRole: 'assistant', body: 'The provider returned 500.', createdAt: '2026-01-01T00:00:00Z', metadata: { error: true } },
    ]);
    expect(isStepMessage(row!)).toBe(true);
    expect(parseStepMessage(row!.metadata)?.step).toMatchObject({ category: 'error', isError: true });
  });
});
