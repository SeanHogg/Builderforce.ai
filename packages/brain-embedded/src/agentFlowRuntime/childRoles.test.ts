import { describe, expect, it } from 'vitest';
import { actionsForChildRole, childRoleMayEdit, isWriterChild } from './childRoles';

describe('childRoleMayEdit', () => {
  it('regression: code and utility edit; review, verify, plan and explore do not (one predicate for both hosts)', () => {
    expect(childRoleMayEdit('code')).toBe(true);
    expect(childRoleMayEdit('utility')).toBe(true);
    for (const role of ['review', 'verify', 'plan', 'explore', 'bogus', undefined]) expect(childRoleMayEdit(role)).toBe(false);
  });
});

describe('isWriterChild', () => {
  it('regression: a writer is an editing role run as a clone, never a child on another agent', () => {
    expect(isWriterChild('code', false)).toBe(true);
    expect(isWriterChild('utility', false)).toBe(true);
    expect(isWriterChild('code', true)).toBe(false);
    expect(isWriterChild('review', false)).toBe(false);
  });
});

describe('actionsForChildRole', () => {
  const read = { name: 'canvas_read', mutates: false as const };
  const write = { name: 'canvas_add', mutates: true as const };
  const dependent = { name: 'canvas_any', mutates: () => false };

  it('regression: a review child gets only the read-only actions; a predicate fails closed', () => {
    expect(actionsForChildRole('review', [read, write, dependent])).toEqual([read]);
    expect(actionsForChildRole('verify', [read, write])).toEqual([read]);
  });

  it('an editing role keeps every action', () => {
    expect(actionsForChildRole('code', [read, write, dependent])).toEqual([read, write, dependent]);
  });
});
