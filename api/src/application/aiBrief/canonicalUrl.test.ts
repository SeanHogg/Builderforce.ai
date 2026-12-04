import { describe, expect, it } from 'vitest';
import { canonicalUrl, fingerprintUrl } from './canonicalUrl';

describe('canonicalUrl', () => {
  it('lowercases the host, drops the fragment, utm_* and the trailing slash', () => {
    expect(canonicalUrl('https://Example.COM/Post/?utm_source=x&id=7&UTM_medium=y#top')).toBe('https://example.com/Post?id=7');
  });

  it('keeps the path case and non-utm query parameters', () => {
    expect(canonicalUrl('https://example.com/A/B?ref=home')).toBe('https://example.com/A/B?ref=home');
  });

  it('collapses a bare host with a slash to the host', () => {
    expect(canonicalUrl('https://example.com/')).toBe('https://example.com');
  });

  it('rejects non-http(s) and unparseable input', () => {
    expect(canonicalUrl('javascript:alert(1)')).toBeNull();
    expect(canonicalUrl('ftp://example.com/x')).toBeNull();
    expect(canonicalUrl('not a url')).toBeNull();
  });
});

describe('fingerprintUrl', () => {
  it('is the same for URLs that canonicalise together and different otherwise', async () => {
    const a = await fingerprintUrl('https://example.com/p/?utm_campaign=a');
    const b = await fingerprintUrl('https://EXAMPLE.com/p#frag');
    const c = await fingerprintUrl('https://example.com/q');
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });

  it('is null when the URL has no canonical form', async () => {
    expect(await fingerprintUrl('mailto:a@b.c')).toBeNull();
  });
});
