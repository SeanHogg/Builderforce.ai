import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const report = vi.hoisted(() => vi.fn());
vi.mock('@/lib/reportError', () => ({
  recordedFailure: <T,>(what: string, fallback: T) => (caught: unknown) => {
    report(what, caught);
    return fallback;
  },
}));

import { invalidateClientCache } from '@/infrastructure/http/readThrough';
import { defaultMessages, loadCatalog } from './catalog';

describe('i18n catalog: a failed catalog fetch is reported', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    report.mockClear();
    invalidateClientCache('');
    vi.stubGlobal('fetch', fetchMock);
    // The server path: the flat catalog only, so the one failing fetch is the catalog's.
    vi.stubGlobal('window', undefined);
  });

  afterEach(() => {
    invalidateClientCache('');
    vi.unstubAllGlobals();
  });

  it('regression: a rejected fetch renders the default catalog and reports why, instead of console-only', async () => {
    fetchMock.mockRejectedValue(new Error('network down'));

    await expect(loadCatalog('de', 'https://example.test')).resolves.toBe(defaultMessages);
    expect(report).toHaveBeenCalledTimes(1);
    const [what, caught] = report.mock.calls[0]!;
    expect(what).toContain('catalog');
    expect(caught).toBeInstanceOf(Error);
  });
});
