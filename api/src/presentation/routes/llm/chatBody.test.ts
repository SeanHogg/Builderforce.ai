/** Reading a chat-completions body: what goes through, and the 400 for a body without messages. */
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import type { HonoEnv } from '../../../env';
import { readChatBody } from './chatBody';

const app = new Hono<HonoEnv>();
app.post('/', async (c) => {
  const body = await readChatBody(c);
  return body instanceof Response ? body : c.json({ body });
});
const post = (body: string) => app.request('/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });

describe('readChatBody', () => {
  it('hands a request over with every field the caller sent', async () => {
    const sent = { model: 'm', messages: [{ role: 'user', content: 'hi' }], temperature: 0.2, vendor_extra: { a: 1 } };
    const res = await post(JSON.stringify(sent));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ body: sent });
  });

  it.each([['no messages', '{"model":"m"}'], ['an empty list', '{"messages":[]}'], ['messages that are not a list', '{"messages":"hi"}']])(
    'answers %s with a 400 that says so', async (_name, body) => {
      const res = await post(body);
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: 'messages array is required' });
    });
});
