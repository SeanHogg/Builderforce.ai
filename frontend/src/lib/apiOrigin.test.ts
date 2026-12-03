import { describe, expect, it } from 'vitest';
import { PRODUCTION_API_ORIGIN, resolveApiBase } from './apiOrigin';

const page = () => 'https://preview.example';

describe('resolveApiBase', () => {
  it('uses an absolute setting as given, without a trailing slash', () => {
    expect(resolveApiBase('http://localhost:8787/', PRODUCTION_API_ORIGIN, page)).toBe('http://localhost:8787');
  });

  it('falls back to the production API when nothing is set', () => {
    expect(resolveApiBase(undefined, PRODUCTION_API_ORIGIN, page)).toBe(PRODUCTION_API_ORIGIN);
    expect(resolveApiBase('  ', PRODUCTION_API_ORIGIN, page)).toBe(PRODUCTION_API_ORIGIN);
  });

  it('hangs a same-origin path off the page origin, so fetch, new URL and the ws derivation all see an absolute URL', () => {
    const base = resolveApiBase('/gateway', PRODUCTION_API_ORIGIN, page);
    expect(base).toBe('https://preview.example/gateway');
    expect(new URL('/api/x'.replace(/^\//, ''), `${base}/`).href).toBe('https://preview.example/gateway/api/x');
    expect(base.replace(/^http/, 'ws')).toBe('wss://preview.example/gateway');
  });
});
