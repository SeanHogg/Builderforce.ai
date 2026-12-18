import { describe, expect, it } from 'vitest';
import { parseRetryAfter } from './byoCooldown';

// `parseRetryAfter` now reads `x-ratelimit-reset-*` through the shared `parseResetDuration`
// and its numbers through the shared `finiteNum`. These pin the seconds it returned before
// the consolidation, header by header.

const NOW = 1_700_000_000_000;
const h = (init: Record<string, string>): Headers => new Headers(init);

describe('parseRetryAfter', () => {
  it('regression: a bare Retry-After "5" is five seconds', () => {
    expect(parseRetryAfter(h({ 'retry-after': '5' }), NOW)).toBe(5);
  });

  it('regression: x-ratelimit-reset-requests "6m0s" is 360 seconds', () => {
    expect(parseRetryAfter(h({ 'x-ratelimit-reset-requests': '6m0s' }), NOW)).toBe(360);
  });

  it('regression: x-ratelimit-reset-requests "1s200ms" is 1.2 seconds', () => {
    expect(parseRetryAfter(h({ 'x-ratelimit-reset-requests': '1s200ms' }), NOW)).toBeCloseTo(1.2, 10);
  });

  it('regression: x-ratelimit-reset-requests "200ms" is 0.2 seconds', () => {
    expect(parseRetryAfter(h({ 'x-ratelimit-reset-requests': '200ms' }), NOW)).toBeCloseTo(0.2, 10);
  });

  it('regression: x-ratelimit-reset-tokens accepts bare seconds and durations alike', () => {
    expect(parseRetryAfter(h({ 'x-ratelimit-reset-tokens': '7' }), NOW)).toBe(7);
    expect(parseRetryAfter(h({ 'x-ratelimit-reset-tokens': '1h' }), NOW)).toBe(3600);
  });

  it('regression: a Retry-After HTTP-date is the seconds until that instant, and a past date clamps to 0', () => {
    const now = Date.parse('Wed, 21 Oct 2015 07:28:00 GMT');
    expect(parseRetryAfter(h({ 'retry-after': 'Wed, 21 Oct 2015 07:28:30 GMT' }), now)).toBe(30);
    expect(parseRetryAfter(h({ 'retry-after': 'Wed, 21 Oct 2015 07:27:00 GMT' }), now)).toBe(0);
  });

  it('regression: an epoch x-ratelimit-reset is read as seconds, or as ms when it is past 1e12', () => {
    expect(parseRetryAfter(h({ 'x-ratelimit-reset': String(NOW / 1000 + 10) }), NOW)).toBe(10);
    expect(parseRetryAfter(h({ 'x-ratelimit-reset': String(NOW + 20_000) }), NOW)).toBe(20);
    expect(parseRetryAfter(h({ 'x-ratelimit-reset': String(NOW / 1000 - 10) }), NOW)).toBe(0);
  });

  it('regression: with several headers present the smallest hint wins', () => {
    const headers = h({
      'retry-after': '30',
      'x-ratelimit-reset-requests': '6m0s',
      'x-ratelimit-reset-tokens': '1s500ms',
      'x-ratelimit-reset': String(NOW / 1000 + 12),
    });
    expect(parseRetryAfter(headers, NOW)).toBe(1.5);
  });

  it('regression: no usable header is null', () => {
    expect(parseRetryAfter(h({}), NOW)).toBeNull();
    expect(parseRetryAfter(h({ 'retry-after': 'soon' }), NOW)).toBeNull();
    expect(parseRetryAfter(h({ 'x-ratelimit-reset-requests': 'later' }), NOW)).toBeNull();
    expect(parseRetryAfter(h({ 'x-ratelimit-reset': 'never' }), NOW)).toBeNull();
  });

  it('regression: empty and blank values are ignored', () => {
    for (const v of ['', '   ']) {
      expect(parseRetryAfter(h({ 'retry-after': v }), NOW)).toBeNull();
      expect(parseRetryAfter(h({ 'x-ratelimit-reset-requests': v, 'x-ratelimit-reset-tokens': v }), NOW)).toBeNull();
      expect(parseRetryAfter(h({ 'x-ratelimit-reset': v }), NOW)).toBeNull();
    }
    // A blank header never shadows a usable one.
    expect(parseRetryAfter(h({ 'retry-after': '   ', 'x-ratelimit-reset-requests': '4s' }), NOW)).toBe(4);
  });

  it('regression: negative values clamp to 0 rather than being dropped', () => {
    expect(parseRetryAfter(h({ 'retry-after': '-5' }), NOW)).toBe(0);
    expect(parseRetryAfter(h({ 'x-ratelimit-reset-requests': '-5' }), NOW)).toBe(0);
  });
});
