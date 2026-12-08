import { describe, expect, it } from 'vitest';
import { parseTenantId } from './adminRouteParams';

describe('parseTenantId', () => {
  it('parses a positive number', () => expect(parseTenantId('42')).toBe(42));
  it('rejects absent, zero, negative and non-numeric values', () => {
    for (const raw of [undefined, '', '0', '-3', 'abc']) expect(parseTenantId(raw)).toBeNull();
  });
});
