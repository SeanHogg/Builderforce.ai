import { describe, expect, it } from 'vitest';
import { mergeFields } from './boardFieldMerge';

describe('mergeFields and whole groups', () => {
  it('regression: a group this tab removed that the other side did not touch is removed, not left as {}', () => {
    const base = { boardId: 'b', kind: 'note', canvasData: { x: 1 }, content: { title: 'T' }, metadata: { a: 1 } };
    const mine = { boardId: 'b', kind: 'note', canvasData: { x: 1 }, content: { title: 'T' } };
    const theirs = { ...base, canvasData: { x: 9 } };
    const result = mergeFields(base, mine, theirs);
    expect(result).toEqual({ conflict: false, payload: { boardId: 'b', kind: 'note', canvasData: { x: 9 }, content: { title: 'T' } } });
    expect(result.conflict === false && 'metadata' in (result.payload as object)).toBe(false);
  });

  it('keeps the group when the other writer added a field to it', () => {
    const base: { content: { title: string }; metadata?: Record<string, number> } = { content: { title: 'T' }, metadata: { a: 1 } };
    const result = mergeFields(base, { content: { title: 'T' } }, { ...base, metadata: { a: 1, b: 2 } });
    expect(result).toEqual({ conflict: false, payload: { content: { title: 'T' }, metadata: { b: 2 } } });
  });

  it('regression: edge fields (data.label, kind) are separate fields', () => {
    const edge = (kind: string, label: string | null) => ({ boardId: 'b', source: 'a', target: 'c', kind, data: { label, metadata: {} } });
    const result = mergeFields(edge('reference', null), edge('reference', 'because'), edge('dependency', null));
    expect(result).toEqual({ conflict: false, payload: edge('dependency', 'because') });
  });
});
