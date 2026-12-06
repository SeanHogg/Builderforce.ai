import { describe, expect, it } from 'vitest';
import { DEFAULT_APP_URL, resolveAppBaseUrl, resolveAppUrlEntries } from './env';

describe('resolveAppBaseUrl', () => {
  it('falls back to the production origin when APP_URL is unset or empty', () => {
    expect(resolveAppBaseUrl({})).toBe(DEFAULT_APP_URL);
    expect(resolveAppBaseUrl({ APP_URL: '' })).toBe(DEFAULT_APP_URL);
  });

  it('takes the first allow-list entry and strips the trailing slash', () => {
    expect(resolveAppBaseUrl({ APP_URL: ' https://app.example.com/ , https://other.example.com' })).toBe('https://app.example.com');
  });
});

describe('resolveAppUrlEntries', () => {
  it('lists every trimmed non-empty entry of the allow-list', () => {
    expect(resolveAppUrlEntries({ APP_URL: 'https://a.test, https://b.test,,' })).toEqual(['https://a.test', 'https://b.test']);
  });

  it('defaults to the production origin', () => {
    expect(resolveAppUrlEntries({})).toEqual([DEFAULT_APP_URL]);
  });
});

describe('regression: no caller spells its own APP_URL fallback', () => {
  it('resolves a trailing-slash APP_URL to a link base that can always append a path', () => {
    expect(`${resolveAppBaseUrl({ APP_URL: 'https://app.example.com/' })}/alerts`).toBe('https://app.example.com/alerts');
  });
});
