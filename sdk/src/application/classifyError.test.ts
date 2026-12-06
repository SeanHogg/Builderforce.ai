import { describe, expect, it } from 'vitest';
import { classifyError } from './classifyError';
import { BuilderforceApiError } from '../infrastructure/httpClient';

/** Build a BuilderforceApiError the way httpClient.toApiError would, exercising
 *  the `details.failovers` extraction. */
function apiError(
  status: number,
  code?: string,
  extras?: { terminal?: boolean; retryAfter?: number },
  details?: unknown,
): BuilderforceApiError {
  return new BuilderforceApiError('boom', status, code, details, undefined, extras);
}

describe('classifyError', () => {
  it('classifies schema_too_complex as terminal + non-retryable', () => {
    const c = classifyError(apiError(422, 'schema_too_complex', { terminal: true }));
    expect(c.kind).toBe('schema_too_complex');
    expect(c.terminal).toBe(true);
    expect(c.retryable).toBe(false);
  });

  it('recognises a schema rejection from the failover breakdown even without a top-level code', () => {
    const err = apiError(422, undefined, { terminal: true }, {
      failovers: [{ model: 'gemini', vendor: 'googleai', code: 422, kind: 'schema', reason: 'schema_too_complex', upstreamStatus: 400 }],
    });
    const c = classifyError(err);
    expect(c.kind).toBe('schema_too_complex');
    expect(c.terminal).toBe(true);
  });

  it('regression: the 402 plan-limit codes (incl. daily_token_limit_reached and seat_spend_cap_reached) classify as token_cap, honouring the gateway terminal flag', () => {
    for (const code of ['daily_token_limit_reached', 'seat_spend_cap_reached']) {
      const c = classifyError(apiError(402, code, { terminal: true, retryAfter: 600 }));
      expect(c).toMatchObject({ kind: 'token_cap', terminal: true, retryable: false, retryAfter: 600, code });
    }
    // The gateway's own flag wins; with no flag the kind-based default stays terminal.
    expect(classifyError(apiError(402, 'ai_credits_exhausted', { terminal: false }))).toMatchObject({ kind: 'token_cap', terminal: false });
    expect(classifyError(apiError(402, 'ai_credits_exhausted')).terminal).toBe(true);
  });

  it('classifies every other plan-limit 402 as terminal token_cap', () => {
    for (const code of ['ai_credits_exhausted', 'container_minutes_exhausted', 'storage_cap_reached', 'byo_fee_unfunded', 'api_balance_exhausted', 'api_key_budget_exceeded', 'plan_feature_unavailable', 'auto_window_exhausted']) {
      const c = classifyError(apiError(402, code, { terminal: true, retryAfter: 3600 }));
      expect(c.kind).toBe('token_cap');
      expect(c.terminal).toBe(true);
      expect(c.retryable).toBe(false);
      expect(c.retryAfter).toBe(3600);
    }
  });

  it('regression: a removed 429 token code is no longer a token_cap (it is a plain rate limit)', () => {
    expect(classifyError(apiError(429, 'plan_token_limit_exceeded')).kind).toBe('rate_limit');
  });

  it('classifies a plain 429 cascade_exhausted as retryable rate_limit (not terminal)', () => {
    const c = classifyError(apiError(429, undefined));
    expect(c.kind).toBe('rate_limit');
    expect(c.terminal).toBe(false);
    expect(c.retryable).toBe(true);
  });

  it('classifies timeout / service_unavailable as retryable', () => {
    expect(classifyError(apiError(408, 'timeout')).retryable).toBe(true);
    expect(classifyError(apiError(503, 'worker_subrequest_exhausted')).retryable).toBe(true);
    expect(classifyError(apiError(502)).kind).toBe('service_unavailable');
  });

  it('classifies auth / invalid_request as terminal', () => {
    expect(classifyError(apiError(401, 'missing_api_key')).kind).toBe('auth');
    expect(classifyError(apiError(401, 'missing_api_key')).terminal).toBe(true);
    expect(classifyError(apiError(400)).kind).toBe('invalid_request');
    expect(classifyError(apiError(400)).terminal).toBe(true);
  });

  it('classifies model_unavailable as non-terminal (drop the pin)', () => {
    const c = classifyError(apiError(503, 'model_unavailable'));
    expect(c.kind).toBe('model_unavailable');
    expect(c.terminal).toBe(false);
  });

  it('handles non-gateway throws: AbortError, network TypeError, unknown', () => {
    const abort = new Error('aborted'); abort.name = 'AbortError';
    expect(classifyError(abort).kind).toBe('aborted');
    expect(classifyError(abort).terminal).toBe(true);

    const net = new TypeError('Failed to fetch');
    expect(classifyError(net).kind).toBe('network');
    expect(classifyError(net).retryable).toBe(true);

    expect(classifyError({ weird: true }).kind).toBe('unknown');
  });
});
