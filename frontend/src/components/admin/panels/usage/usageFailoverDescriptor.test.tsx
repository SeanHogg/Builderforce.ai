import { describe, expect, it } from 'vitest';
import { usageFailoverDescriptor, isRateLimited, type FailoverRow } from './usageFailoverDescriptor';

const row = (over: Partial<FailoverRow>): FailoverRow => ({ vendor: 'openai', model: 'm', errorCode: 500, count: 1, ...over } as FailoverRow);
const t = ((key: string) => key) as never;
const descriptor = usageFailoverDescriptor(t, (n) => String(n));

describe('usageFailoverDescriptor', () => {
  it('regression: the failover table is a read-only descriptor for the shared Collection', () => {
    expect(descriptor.entity).toBeNull();
    expect(descriptor.columns.map((c) => c.key)).toEqual(['vendor', 'model', 'errorCode', 'count']);
    expect(descriptor.columns.filter((c) => c.align === 'end').map((c) => c.key)).toEqual(['errorCode', 'count']);
  });

  it('orders vendor first, then count descending', () => {
    const vendor = descriptor.columns[0].compare!;
    const rows = [row({ vendor: 'nvidia', count: 1 }), row({ vendor: 'cerebras', count: 2 }), row({ vendor: 'cerebras', count: 9 })];
    expect([...rows].sort(vendor).map((r) => `${r.vendor}${r.count}`)).toEqual(['cerebras9', 'cerebras2', 'nvidia1']);
  });

  it('flags 429 rows only', () => {
    expect(isRateLimited(row({ errorCode: 429 }))).toBe(true);
    expect(isRateLimited(row({ errorCode: 503 }))).toBe(false);
  });
});
