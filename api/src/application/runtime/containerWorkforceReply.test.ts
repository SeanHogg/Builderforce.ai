import { describe, expect, it } from 'vitest';
import { containerWorkforceReply } from './containerWorkforce';

describe('containerWorkforceReply', () => {
  it('regression: 409 is "no run is live" (null), never an error', async () => {
    expect(await containerWorkforceReply(Response.json({ attached: false }, { status: 409 }))).toBeNull();
  });

  it('returns a runtime answer', async () => {
    const answer = { ok: true, result: { running: true } };
    expect(await containerWorkforceReply(Response.json(answer))).toEqual(answer);
  });

  it('regression: an unreadable reply throws with why, never read as "nothing attached"', async () => {
    await expect(containerWorkforceReply(new Response('<html>', { status: 502 }))).rejects.toThrow('reply was not JSON (502)');
  });

  it('a non-answer throws its detail, or the status', async () => {
    await expect(containerWorkforceReply(Response.json({ detail: 'boom' }, { status: 500 }))).rejects.toThrow('boom');
    await expect(containerWorkforceReply(Response.json({ nope: 1 }))).rejects.toThrow('status 200');
  });
});
