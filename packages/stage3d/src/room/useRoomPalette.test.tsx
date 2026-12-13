// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { ROOM_TOKENS, type RoomColorRole } from './roomSeating';
import { useRoomPalette } from './useRoomPalette';

const ROLES = Object.keys(ROOM_TOKENS) as RoomColorRole[];

function paintTokens(value: string) {
  for (const role of ROLES) document.documentElement.style.setProperty(ROOM_TOKENS[role][0], value);
}

afterEach(() => {
  for (const role of ROLES) document.documentElement.style.removeProperty(ROOM_TOKENS[role][0]);
});

describe('useRoomPalette', () => {
  it('regression: a theme flip never paints the old theme\'s colours under the new theme\'s lighting', () => {
    paintTokens('rgb(10, 0, 0)');
    const { result, rerender } = renderHook(({ theme }) => useRoomPalette(theme), { initialProps: { theme: 'dark' as 'light' | 'dark' } });
    expect(result.current.bodyLightness).toBe(62);
    for (const role of ROLES) expect(result.current[role]).toBe('rgb(10, 0, 0)');

    // The theme attribute (and so the tokens) flip together with the prop, BEFORE any observer callback has run.
    paintTokens('rgb(20, 0, 0)');
    rerender({ theme: 'light' });
    // The very render that carries the new lighting carries the new colours: one read, one memo.
    expect(result.current.bodyLightness).toBe(46);
    for (const role of ROLES) expect(result.current[role]).toBe('rgb(20, 0, 0)');
  });
});
