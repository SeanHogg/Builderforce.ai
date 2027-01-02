// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { heldObjectIds, useHeldByOthers } from './useHeldByOthers';

const MEMBERS = [
  { userId: 'me', selection: ['mine'] },
  { userId: 'ann', selection: ['b'] },
  { userId: 'bo', selection: ['a'] },
  // Selecting several takes no lease, and neither does selecting none.
  { userId: 'cy', selection: ['x', 'y'] },
  { userId: 'di', selection: [] },
  { userId: 'ed' },
];

it('holds the one object each other person has selected', () => {
  expect(heldObjectIds(MEMBERS, 'me')).toEqual(['a', 'b']);
  expect(heldObjectIds([...MEMBERS, { userId: 'flo', selection: ['a'] }], 'me')).toEqual(['a', 'b']);
});

it('regression: only who may edit the board holds what they have selected', () => {
  const roles = ['viewer', 'commenter', 'editor', 'runner', 'owner'] as const;
  expect(heldObjectIds(roles.map((role) => ({ userId: role, role, selection: [`of-${role}`] })), 'me')).toEqual(['of-editor', 'of-owner', 'of-runner']);
});

it('regression: it is the same set until what is held changes, though people move', () => {
  const { result, rerender } = renderHook(({ members }) => useHeldByOthers(members, 'me'), { initialProps: { members: MEMBERS } });
  const first = result.current;
  rerender({ members: MEMBERS.map((member) => ({ ...member })) });
  expect(result.current).toBe(first);
  rerender({ members: [{ userId: 'ann', selection: ['c'] }] });
  expect([...result.current]).toEqual(['c']);
});
