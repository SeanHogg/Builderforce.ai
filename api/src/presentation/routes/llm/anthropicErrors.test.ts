import { describe, expect, it } from 'vitest';
import { anthropicErrorBody, anthropicErrorType, toAnthropicErrorResponse } from './anthropicErrors';

describe('anthropicErrorType', () => {
  it.each([
    [400, 'invalid_request_error'], [409, 'invalid_request_error'], [401, 'authentication_error'],
    [402, 'permission_error'], [403, 'permission_error'], [404, 'not_found_error'], [413, 'request_too_large'],
    [429, 'rate_limit_error'], [500, 'api_error'], [503, 'api_error'], [529, 'overloaded_error'],
  ])('maps %i to %s', (status, type) => {
    expect(anthropicErrorType(status)).toBe(type);
  });
});

describe('toAnthropicErrorResponse', () => {
  it("regression: re-shapes the gateway's refusal as { type: 'error', error: { type, message } }, keeping status and Retry-After", async () => {
    const refusal = new Response(JSON.stringify({ error: 'Plan daily token limit reached', code: 'plan_token_limit_exceeded' }), {
      status: 429, headers: { 'content-type': 'application/json', 'retry-after': '120' },
    });
    const res = await toAnthropicErrorResponse(refusal);
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('120');
    expect(await res.json()).toEqual({
      type: 'error',
      error: { type: 'rate_limit_error', message: 'Plan daily token limit reached', code: 'plan_token_limit_exceeded' },
    });
  });

  it('reads an object-form error message', async () => {
    const res = await toAnthropicErrorResponse(new Response(JSON.stringify({ error: { message: 'nope' } }), { status: 402 }));
    expect(await res.json()).toEqual({ type: 'error', error: { type: 'permission_error', message: 'nope' } });
  });

  it('types a non-JSON refusal instead of throwing', async () => {
    const res = await toAnthropicErrorResponse(new Response('gateway timeout', { status: 504 }));
    expect(res.status).toBe(504);
    expect(((await res.json()) as { type: string }).type).toBe('error');
  });

  it('passes a 2xx (an idempotent replay) through untouched', async () => {
    const ok = new Response('{"id":"x"}', { status: 200 });
    expect(await toAnthropicErrorResponse(ok)).toBe(ok);
  });
});

describe('anthropicErrorBody', () => {
  it('omits code when none is given', () => {
    expect(anthropicErrorBody(400, 'bad')).toEqual({ type: 'error', error: { type: 'invalid_request_error', message: 'bad' } });
  });
});
