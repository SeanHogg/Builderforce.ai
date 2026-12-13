import { describe, expect, it } from 'vitest';
import { domainErrorHandler } from './domainErrorHandler';

class DomainThing extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}
class MissingThing extends Error {}

describe('domainErrorHandler', () => {
  it('passes a successful response through', async () => {
    const handle = domainErrorHandler(DomainThing);
    const res = await handle(async () => Response.json({ ok: true }));
    expect(await res.json()).toEqual({ ok: true });
  });

  it('answers the named error as { error } at its own status', async () => {
    const handle = domainErrorHandler(DomainThing);
    const res = await handle(async () => { throw new DomainThing('nope', 409); });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'nope' });
  });

  it('answers a fixed-status class at that status', async () => {
    const handle = domainErrorHandler(DomainThing, [MissingThing, 404]);
    const res = await handle(async () => { throw new MissingThing('gone'); });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'gone' });
  });

  it('rethrows anything else', async () => {
    const handle = domainErrorHandler(DomainThing);
    await expect(handle(async () => { throw new Error('boom'); })).rejects.toThrow('boom');
  });

  it('regression: the ltiRegistration/signature/sso/webSurface handlers keep their status + body', async () => {
    const handle = domainErrorHandler(DomainThing, [MissingThing, 404]);
    const bad = await handle(async () => { throw new DomainThing('That is not a page id.', 400); });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: 'That is not a page id.' });
  });
});
