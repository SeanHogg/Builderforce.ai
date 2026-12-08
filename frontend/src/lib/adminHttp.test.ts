import { beforeEach, describe, expect, it, vi } from 'vitest';

const adminRequest = vi.hoisted(() => vi.fn());
vi.mock('./apiClient', () => ({ adminRequest }));

import { adminQuery, adminSend, withQueryParam } from './adminHttp';

describe('adminQuery', () => {
  it('returns an empty string when there is nothing to send', () => {
    expect(adminQuery()).toBe('');
    expect(adminQuery({})).toBe('');
  });

  it('skips undefined, null and empty values', () => {
    expect(adminQuery({ a: undefined, b: null, c: '', d: 'x' })).toBe('?d=x');
  });

  it('stringifies numbers and booleans', () => {
    expect(adminQuery({ ok: true, days: 30 })).toBe('?ok=true&days=30');
  });

  it('regression: adminQuery omits 0 and false like the old if (value) builders (limit=0 / offset=0 are not sent)', () => {
    expect(adminQuery({ limit: 0, offset: 0, ok: false, days: 30 })).toBe('?days=30');
  });

  it('encodes values and preserves key order', () => {
    expect(adminQuery({ q: 'a b&c', z: 1 })).toBe('?q=a+b%26c&z=1');
  });

  it('accepts an interface-typed filter object', () => {
    interface Filters { q?: string; limit?: number }
    const filters: Filters = { limit: 5 };
    expect(adminQuery(filters)).toBe('?limit=5');
  });

  it('regression: omits null/undefined/"" values like the old hand-rolled builders did', () => {
    expect(adminQuery({ status: null, q: '', tenantId: undefined, limit: 10 })).toBe('?limit=10');
  });
});

describe('adminQuery keepFalsy', () => {
  it('regression: keys the old code guarded with `!= null` (limit/page/days) are still sent when 0', () => {
    expect(adminQuery({ q: '', days: 0, page: 0, limit: 0, offset: 0 }, ['days', 'page', 'limit'])).toBe('?days=0&page=0&limit=0');
  });
  it('still omits null/undefined for kept keys', () => {
    expect(adminQuery({ limit: undefined, days: null }, ['limit', 'days'])).toBe('');
  });
});

describe('withQueryParam', () => {
  it('appends false/0 explicitly and starts the query string when empty', () => {
    expect(withQueryParam('', 'success', false)).toBe('?success=false');
    expect(withQueryParam('?a=1', 'handled', false)).toBe('?a=1&handled=false');
    expect(withQueryParam('?a=1', 'n', 0)).toBe('?a=1&n=0');
  });

  it('leaves the query untouched for null/undefined', () => {
    expect(withQueryParam('?a=1', 'x', undefined)).toBe('?a=1');
    expect(withQueryParam('', 'x', null)).toBe('');
  });
});

describe('adminSend', () => {
  beforeEach(() => {
    adminRequest.mockReset();
    adminRequest.mockResolvedValue({ ok: true });
  });

  it('serialises the body as JSON with the given method', async () => {
    await expect(adminSend('PATCH', '/api/admin/x/1', { a: 1 })).resolves.toEqual({ ok: true });
    expect(adminRequest).toHaveBeenCalledWith('/api/admin/x/1', { method: 'PATCH', body: '{"a":1}' });
  });

  it('sends an explicit empty object as {}', async () => {
    await adminSend('POST', '/api/admin/x', {});
    expect(adminRequest).toHaveBeenCalledWith('/api/admin/x', { method: 'POST', body: '{}' });
  });

  it('regression: sends no body at all when none is given (bare POST, DELETE)', async () => {
    await adminSend('DELETE', '/api/admin/x/1');
    expect(adminRequest).toHaveBeenCalledWith('/api/admin/x/1', { method: 'DELETE', body: undefined });
  });
});
