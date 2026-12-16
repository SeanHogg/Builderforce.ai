import { describe, expect, it } from 'vitest';
import { mergeFields } from './boardFieldMerge';
import { samePayload } from './boardRecords';

const card = (content: Record<string, unknown> = {}) => ({ boardId: 'b', kind: 'note', content: { title: 'T', ...content } });

describe('absent is not null', () => {
  it('samePayload: an absent value differs from null, and two absent values are the same', () => {
    expect(samePayload(undefined, null)).toBe(false);
    expect(samePayload(null, undefined)).toBe(false);
    expect(samePayload(undefined, undefined)).toBe(true);
    expect(samePayload({ b: 1, a: 2 }, { a: 2, b: 1 })).toBe(true);
  });

  it('regression: boardFieldMerge sees a field that went from absent to null as a change and keeps it', () => {
    const result = mergeFields(card(), card({ subtitle: null }), card());
    expect(result).toEqual({ conflict: false, payload: card({ subtitle: null }) });
  });

  it('regression: absent to null against a writer that set a value is a conflict on that field', () => {
    const result = mergeFields(card(), card({ subtitle: null }), card({ subtitle: 'theirs' }));
    expect(result).toEqual({ conflict: true, fields: ['content.subtitle'] });
  });
});
