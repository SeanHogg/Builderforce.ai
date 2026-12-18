import { describe, expect, it, vi } from 'vitest';

vi.mock('../ide/siteData', () => ({ submitSiteRecord: vi.fn() }));
vi.mock('../ide/siteSubmissionMeta', () => ({ siteSubmissionMeta: vi.fn() }));
vi.mock('../ide/siteTraffic', () => ({ siteForProject: vi.fn() }));

import { siteCollectionWriter } from './siteCollectionWriter';

describe('siteCollectionWriter — the handler origin', () => {
  it('regression: every handler write is submitted as `origin: handler`, the only origin that may write a conversion-owned collection (round 7, M5)', async () => {
    const findSite = vi.fn(async () => ({ siteId: 55 }));
    const submit = vi.fn(async () => ({ ok: true as const, recordId: 1, accepted: true as const, audienceAdded: false }));
    const write = siteCollectionWriter({} as never, {} as never, 3, 7, undefined, { findSite, submit, meta: vi.fn() } as never);
    await write({ collection: 'srv-todos', record: { title: 'Milk' } });
    expect(submit).toHaveBeenCalledWith(expect.objectContaining({ siteId: 55, collectionName: 'srv-todos', origin: 'handler' }));
  });

  it('keeps the datastore’s refusal and its status', async () => {
    const submit = vi.fn(async () => ({ ok: false as const, status: 404 as const, error: '"srv-signups" was not created by server conversion, so a handler cannot use it.' }));
    const write = siteCollectionWriter({} as never, {} as never, 3, 7, undefined, { findSite: vi.fn(async () => ({ siteId: 55 })), submit, meta: vi.fn() } as never);
    await expect(write({ collection: 'srv-signups', record: {} })).resolves.toEqual({
      ok: false, status: 404, error: '"srv-signups" was not created by server conversion, so a handler cannot use it.',
    });
  });
});
