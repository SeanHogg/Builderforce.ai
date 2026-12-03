// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { modKeyLabel, modShortcutLabel, useModKeyLabel } from './shortcutLabel';

afterEach(() => vi.unstubAllGlobals());

describe('modKeyLabel', () => {
  it('is Cmd on macOS and iOS', () => {
    expect(modKeyLabel({ platform: 'MacIntel' })).toBe('⌘');
    expect(modKeyLabel({ platform: 'iPhone' })).toBe('⌘');
    expect(modKeyLabel({ userAgentData: { platform: 'macOS' }, platform: 'Win32' })).toBe('⌘');
  });

  it('is Ctrl on Windows and Linux', () => {
    expect(modKeyLabel({ platform: 'Win32' })).toBe('Ctrl');
    expect(modKeyLabel({ platform: 'Linux x86_64' })).toBe('Ctrl');
  });

  it('is Ctrl with no navigator at all (the server)', () => {
    expect(modKeyLabel(undefined)).toBe('Ctrl');
  });
});

describe('modShortcutLabel', () => {
  it('joins the modifier and the key', () => {
    expect(modShortcutLabel('K', 'Ctrl')).toBe('Ctrl K');
    expect(modShortcutLabel('B', '⌘')).toBe('⌘ B');
  });
});

describe('useModKeyLabel', () => {
  it('reads the device platform on the client', () => {
    vi.stubGlobal('navigator', { platform: 'MacIntel', userAgent: '' });
    expect(renderHook(() => useModKeyLabel()).result.current).toBe('⌘');
  });
});
