// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyPreference, applyTheme, followSystemTheme, resolveTheme, savedPreference, savedTheme, THEME_EVENT } from './theme';

function stubMatchMedia(initialDark: boolean) {
  let dark = initialDark;
  const listeners = new Set<() => void>();
  vi.stubGlobal('matchMedia', () => ({
    get matches() { return dark; },
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  }));
  return {
    flip(next: boolean) { dark = next; listeners.forEach((fn) => fn()); },
    listenerCount: () => listeners.size,
  };
}

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
});
afterEach(() => vi.unstubAllGlobals());

describe('resolveTheme', () => {
  it('lets a fixed choice win over the OS', () => {
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });
  it('follows the OS for system', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
  });
});

describe('the saved preference', () => {
  it('defaults to dark and reads light and system back', () => {
    stubMatchMedia(false);
    expect(savedPreference()).toBe('dark');
    window.localStorage.setItem('bf-theme', 'light');
    expect(savedPreference()).toBe('light');
    window.localStorage.setItem('bf-theme', 'system');
    expect(savedPreference()).toBe('system');
    expect(savedTheme()).toBe('light');
  });

  it('treats anything unknown as dark', () => {
    window.localStorage.setItem('bf-theme', 'sepia');
    expect(savedPreference()).toBe('dark');
  });
});

describe('applyPreference', () => {
  it('persists the PREFERENCE (system) but puts the RESOLVED theme on the document, and broadcasts it', () => {
    stubMatchMedia(false);
    const seen: string[] = [];
    window.addEventListener(THEME_EVENT, (event) => seen.push((event as CustomEvent<string>).detail));
    applyPreference('system');
    expect(window.localStorage.getItem('bf-theme')).toBe('system');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(seen).toContain('light');
  });

  it('applyTheme stays a fixed two-theme write', () => {
    applyTheme('light');
    expect(window.localStorage.getItem('bf-theme')).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
  });
});

describe('followSystemTheme', () => {
  it('re-applies live while the preference is system, without persisting', () => {
    const media = stubMatchMedia(true);
    applyPreference('system');
    expect(document.documentElement.dataset.theme).toBe('dark');
    const stop = followSystemTheme();
    media.flip(false);
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(window.localStorage.getItem('bf-theme')).toBe('system');
    stop();
    expect(media.listenerCount()).toBe(0);
  });

  it('ignores the OS when the person chose a fixed theme', () => {
    const media = stubMatchMedia(true);
    applyPreference('dark');
    followSystemTheme();
    media.flip(false);
    expect(document.documentElement.dataset.theme).toBe('dark');
  });
});
