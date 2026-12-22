// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { hrefWithoutPublishLink, publishFocusFromSearch, useCanvasFocusState } from './useCanvasFocusState';

/** `/create/<sessionId>?publish=<objectId>` opens the publish panel on that card — where the VS Code World's Sell lands. */
describe('the publish deep link', () => {
  afterEach(() => window.history.replaceState(null, '', '/'));

  it('reads an object id from ?publish=', () => {
    expect(publishFocusFromSearch('?publish=3f2a9c1e-0b4d-4e6f-8a1b-2c3d4e5f6a7b')).toBe('3f2a9c1e-0b4d-4e6f-8a1b-2c3d4e5f6a7b');
  });

  it('ignores a missing or unsafe value', () => {
    for (const search of ['', '?publish=', '?publish=%3Cscript%3E', `?publish=${'a'.repeat(65)}`]) expect(publishFocusFromSearch(search), search).toBeNull();
  });

  it('regression: a board opened from the link starts with the publish panel focused on that card', () => {
    window.history.replaceState(null, '', '/create/s1?publish=room-1');
    const { result } = renderHook(() => useCanvasFocusState());
    expect(result.current.publishFocus).toBe('room-1');
  });

  it('regression: the link is dropped from the address once read, so a reload does not reopen the panel', () => {
    window.history.replaceState(null, '', '/create/s1?tab=world&publish=room-1#board');
    const { result } = renderHook(() => useCanvasFocusState());
    expect(result.current.publishFocus).toBe('room-1');
    expect(`${window.location.pathname}${window.location.search}${window.location.hash}`).toBe('/create/s1?tab=world#board');
  });

  it('strips only the publish param', () => {
    expect(hrefWithoutPublishLink('https://x.example/create/s1?publish=a&b=2')).toBe('/create/s1?b=2');
    expect(hrefWithoutPublishLink('https://x.example/create/s1?publish=a')).toBe('/create/s1');
    expect(hrefWithoutPublishLink('https://x.example/create/s1?b=2')).toBeNull();
  });

  it('a board opened without the link has no publish panel', () => {
    const { result } = renderHook(() => useCanvasFocusState());
    expect(result.current.publishFocus).toBeNull();
  });
});
