// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { OPEN_COMMAND_PALETTE_EVENT, openCommandPalette } from './commandPalette';

describe('openCommandPalette', () => {
  it('dispatches the one window event the mounted palette listens for', () => {
    const listener = vi.fn();
    window.addEventListener(OPEN_COMMAND_PALETTE_EVENT, listener);
    openCommandPalette();
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener(OPEN_COMMAND_PALETTE_EVENT, listener);
  });
});
