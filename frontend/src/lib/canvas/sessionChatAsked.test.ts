// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { askForSessionChat, forgetSessionChat, sessionChatAsked, useSessionChatAsked } from './sessionChatAsked';

beforeEach(() => act(() => forgetSessionChat()));

it('regression: the board of the session opens its chat once for each time it was asked for', () => {
  const open = vi.fn();
  renderHook(() => useSessionChatAsked('a', open));
  act(() => askForSessionChat('a'));
  expect(open).toHaveBeenCalledTimes(1);
  expect(sessionChatAsked()).toBeNull();
  act(() => askForSessionChat('a'));
  expect(open).toHaveBeenCalledTimes(2);
});

it('regression: a chat asked for before its board stands waits for it, and no other board opens one', () => {
  const open = vi.fn(), other = vi.fn();
  act(() => askForSessionChat('a'));
  expect(sessionChatAsked()).toBe('a');
  renderHook(() => useSessionChatAsked('b', other));
  const { rerender } = renderHook(({ ready }) => useSessionChatAsked('a', ready ? open : undefined), { initialProps: { ready: false } });
  expect(open).not.toHaveBeenCalled();
  rerender({ ready: true });
  expect(open).toHaveBeenCalledTimes(1);
  expect(other).not.toHaveBeenCalled();
});

it('regression: one that is not wanted any more is not opened later', () => {
  const open = vi.fn();
  act(() => { askForSessionChat('a'); forgetSessionChat(); });
  renderHook(() => useSessionChatAsked('a', open));
  expect(open).not.toHaveBeenCalled();
});
