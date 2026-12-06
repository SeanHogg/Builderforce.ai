import { describe, expect, it } from 'vitest';
import { INVALID_JSON_ERROR, parseJsonFrame, parseTypedFrame, readJsonBody } from './json';

const body = (raw: string) => new Request('https://x/y', { method: 'POST', body: raw });

describe('readJsonBody — the one request-body guard', () => {
  it('returns the parsed value', async () => {
    expect(await readJsonBody<{ a: number }>(body('{"a":1}'))).toEqual({ a: 1 });
  });

  it('regression: an unreadable body is null for every handler, not a thrown SyntaxError', async () => {
    expect(await readJsonBody(body('{not json'))).toBeNull();
    expect(await readJsonBody(body(''))).toBeNull();
    expect(await readJsonBody(body('null'))).toBeNull();
  });

  it('names the shared error code once', () => {
    expect(INVALID_JSON_ERROR).toBe('invalid_json');
  });
});

describe('parseJsonFrame — the one WebSocket frame guard', () => {
  it('returns a plain object frame', () => {
    expect(parseJsonFrame('{"type":"join","name":"Ada"}')).toEqual({ type: 'join', name: 'Ada' });
  });

  it('rejects binary frames, invalid JSON, arrays, scalars and empty text', () => {
    for (const raw of [new ArrayBuffer(2), '', '{oops', '[1]', '42', '"s"', 'null', undefined]) {
      expect(parseJsonFrame(raw)).toBeNull();
    }
  });

  it('parseTypedFrame additionally needs a string type', () => {
    expect(parseTypedFrame('{"type":"x"}')).toEqual({ type: 'x' });
    expect(parseTypedFrame('{"type":3}')).toBeNull();
    expect(parseTypedFrame('{}')).toBeNull();
  });
});
