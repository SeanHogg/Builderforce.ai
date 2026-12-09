import { describe, expect, it } from 'vitest';
import { flattenFields, mergeFields, mirrorPathsOf } from './boardFieldMerge';

const card = (over: Record<string, unknown> = {}, content: Record<string, unknown> = {}) => ({
  boardId: 'b', kind: 'note', canvasData: { x: 0, y: 0 }, content: { title: 'T', text: 'body', ...content }, ...over,
});

describe('flattenFields', () => {
  it('splits content / canvasData / metadata groups into group.field paths and keeps everything else whole', () => {
    const flat = flattenFields({ boardId: 'b', content: { title: 'T' }, canvasData: { x: 1 }, tags: ['a'] });
    expect([...flat]).toEqual([['boardId', 'b'], ['content.title', 'T'], ['canvasData.x', 1], ['tags', ['a']]]);
  });

  it('keeps a non-object group as one field and tolerates a non-object payload', () => {
    expect(flattenFields({ content: null }).get('content')).toBeNull();
    expect(flattenFields({ content: ['a'] }).get('content')).toEqual(['a']);
    expect(flattenFields(undefined).size).toBe(0);
  });
});

describe('mirrorPathsOf', () => {
  it('names the live-turn mirror of a Brain object only', () => {
    expect(mirrorPathsOf({ kind: 'chat', content: {} })).toContain('content.messages');
    expect(mirrorPathsOf({ kind: 'note', content: { kind: 'chat' } })).toContain('content.trace');
    expect(mirrorPathsOf(card()).size).toBe(0);
    expect(mirrorPathsOf(null).size).toBe(0);
  });
});

describe('mergeFields', () => {
  const base = card();

  it('merges disjoint edits: the other writer\'s fields stand, this tab\'s changed fields are applied', () => {
    const mine = card({}, { title: 'mine' });
    const theirs = card({ canvasData: { x: 50, y: 0 } });
    expect(mergeFields(base, mine, theirs)).toEqual({ conflict: false, payload: card({ canvasData: { x: 50, y: 0 } }, { title: 'mine' }) });
  });

  it('conflicts only on the fields both sides changed to different values', () => {
    const result = mergeFields(base, card({}, { title: 'mine', text: 'mine body' }), card({}, { title: 'theirs' }));
    expect(result).toEqual({ conflict: true, fields: ['content.title'] });
  });

  it('is no conflict when both sides changed a field to the same value', () => {
    const result = mergeFields(base, card({}, { title: 'same' }), card({}, { title: 'same' }));
    expect(result.conflict).toBe(false);
  });

  it('keeps a field the other writer added and removes one this tab removed', () => {
    const mine = card({}, { text: undefined });
    delete (mine.content as Record<string, unknown>).text;
    const theirs = card({}, { extra: 1 });
    const result = mergeFields(base, mine, theirs);
    expect(result).toEqual({ conflict: false, payload: { ...theirs, content: { title: 'T', extra: 1 } } });
  });

  it('treats a whole group replaced by one side and a field inside it by the other as a collision', () => {
    const result = mergeFields(base, card({}, { title: 'mine' }), card({ content: null }));
    expect(result.conflict).toBe(true);
  });

  it('never makes the Brain mirror a conflict: this tab\'s changed mirror wins, the rest of theirs stands', () => {
    const brain = (content: Record<string, unknown>, over: Record<string, unknown> = {}) => ({ boardId: 'b', kind: 'chat', content: { title: 'Brain', ...content }, ...over });
    const result = mergeFields(brain({ messages: [] }), brain({ messages: ['mine'], aiResponse: 'mine' }), brain({ messages: ['theirs'], trace: [1] }));
    expect(result).toEqual({ conflict: false, payload: brain({ messages: ['mine'], trace: [1], aiResponse: 'mine' }) });
  });

  it('still conflicts on a real field of a Brain object', () => {
    const brain = (title: string) => ({ boardId: 'b', kind: 'chat', content: { title } });
    expect(mergeFields(brain('Brain'), brain('Mine'), brain('Theirs')).conflict).toBe(true);
  });
});
