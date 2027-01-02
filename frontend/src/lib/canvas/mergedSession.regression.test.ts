// @vitest-environment jsdom
/** An old address of a session that was merged into another one. */
import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { noteSessionMerged, useFollowMergedSession } from './mergedSession';

const follow = (id: string, onScreen = true) => {
  const go = vi.fn();
  return { go, ...renderHook((props: { onScreen: boolean }) => useFollowMergedSession(id, props.onScreen, go), { initialProps: { onScreen } }) };
};

it('regression: the page of a session that was merged goes on to the one it was merged into', () => {
  const old = follow('old'), other = follow('other');
  noteSessionMerged('old', 'whole');
  expect(old.go).toHaveBeenCalledWith('whole');
  expect(other.go).not.toHaveBeenCalled();
});

it('regression: a board that is kept behind another page moves nobody', () => {
  const { go, rerender } = follow('old', false);
  noteSessionMerged('old', 'whole');
  expect(go).not.toHaveBeenCalled();
  rerender({ onScreen: true });
  expect(go).not.toHaveBeenCalled();
});

it('regression: once the merge is taken back, the address opens the session itself', () => {
  const first = follow('old');
  noteSessionMerged('old', 'whole');
  first.unmount();
  expect(follow('old').go).not.toHaveBeenCalled();
});
