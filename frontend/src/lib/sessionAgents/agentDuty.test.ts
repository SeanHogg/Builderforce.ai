import { describe, expect, it } from 'vitest';
import { ASKABLE_TOOLS, dutyOf, dutyToSave, isReadOnly, sameDuty } from './agentDuty';
import { assignment, OBJECT_ID } from './sessionAgentTestkit';

const option = { kind: 'builtin' as const, ref: 'seat:finance', name: 'CFO', role: null, area: 'measure' as const };

describe('an agent\'s duty', () => {
  it('a new one asks a person before each change', () => {
    expect(dutyOf(undefined)).toEqual({ instructions: '', model: null, access: { objects: {}, default: 'ask', askFirst: [] }, acceptance: [] });
  });

  it('is the same whatever order its access was written in', () => {
    const a = dutyOf(assignment({ access: { objects: { a: 'read', b: 'edit' }, default: 'none', askFirst: ['canvas.objects.add', 'canvas.objects.delete'] } }));
    const b = dutyOf(assignment({ access: { objects: { b: 'edit', a: 'read' }, default: 'none', askFirst: ['canvas.objects.delete', 'canvas.objects.add'] } }));
    expect(sameDuty(a, b)).toBe(true);
    expect(sameDuty(a, { ...b, instructions: 'Else' })).toBe(false);
  });

  it('is sent trimmed, without the empty "done when" lines', () => {
    const duty = { ...dutyOf(undefined), instructions: ' Watch the costs ', acceptance: [{ id: 'a', text: ' One ' }, { id: 'b', text: ' ' }] };
    expect(dutyToSave(option, duty)).toMatchObject({ agentKind: 'builtin', agentRef: 'seat:finance', name: 'CFO', instructions: 'Watch the costs', acceptance: [{ id: 'a', text: 'One' }] });
  });

  it('is read only when no rule lets it change anything', () => {
    const withAccess = (objects: Record<string, 'read' | 'edit' | 'ask'>, level: 'none' | 'read' | 'ask') => ({ ...dutyOf(undefined), access: { objects, default: level, askFirst: [] } });
    expect(isReadOnly(withAccess({ [OBJECT_ID]: 'read' }, 'none'))).toBe(true);
    expect(isReadOnly(withAccess({ [OBJECT_ID]: 'edit' }, 'read'))).toBe(false);
    expect(isReadOnly(withAccess({}, 'ask'))).toBe(false);
  });

  it('regression: an object it cannot see is nothing it can change', () => {
    const hidden = { ...dutyOf(undefined), access: { objects: { [OBJECT_ID]: 'none' as const }, default: 'read' as const, askFirst: [] } };
    expect(isReadOnly(hidden)).toBe(true);
    expect(dutyToSave(option, hidden).access?.objects).toEqual({ [OBJECT_ID]: 'none' });
  });

  it('offers to ask first only about tools that change the board', () => {
    expect(ASKABLE_TOOLS).toContain('canvas.objects.update');
    expect(ASKABLE_TOOLS).not.toContain('canvas.board.read');
  });
});
