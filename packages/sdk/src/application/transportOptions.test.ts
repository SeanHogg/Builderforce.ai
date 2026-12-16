import { describe, expect, it } from 'vitest';
import type { PerCallOptions } from '../domain/types';
import { splitTransportOptions } from './transportOptions';

describe('splitTransportOptions', () => {
  it('keeps transport options out of the body and in the request options', () => {
    const signal = new AbortController().signal;
    const { body, request } = splitTransportOptions({ model: 'm', timeoutMs: 5, signal, idempotencyKey: 'k' });
    expect(body).toEqual({ model: 'm' });
    expect(request).toEqual({ timeoutMs: 5, signal, headers: { 'Idempotency-Key': 'k' } });
  });

  it('adds no headers when there is no idempotency key', () => {
    const params: PerCallOptions & { model: string } = { model: 'm' };
    const { body, request } = splitTransportOptions(params);
    expect(body).toEqual({ model: 'm' });
    expect('headers' in request).toBe(false);
  });

  it('regression: one splitter serves chat, embeddings and images params alike', () => {
    expect(splitTransportOptions({ input: 'x', idempotencyKey: 'a' }).request.headers).toEqual({ 'Idempotency-Key': 'a' });
    expect(splitTransportOptions({ prompt: 'p', idempotencyKey: 'b' }).request.headers).toEqual({ 'Idempotency-Key': 'b' });
  });
});
