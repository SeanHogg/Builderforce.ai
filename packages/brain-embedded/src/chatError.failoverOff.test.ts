import { describe, expect, it } from 'vitest';
import { BrainRequestError, brainRequestError, chatErrorAction, FAILOVER_DISABLED, markFailoverDisabled } from './chatError';
import { pickThenAuto } from './hostPickFallback';
import { TransportError } from './streamErrors';

describe('regression: failover_off remedy (PRD 51 D3)', () => {
  it('the gateway FAILOVER_DISABLED envelope (429, nested code) maps to failover_off, not a generic rate limit', () => {
    const err = brainRequestError(429, { error: { message: 'busy', code: FAILOVER_DISABLED, reason: 'auto_select_off', type: 'rate_limit_error' } });
    expect(chatErrorAction(err)).toEqual({ kind: 'failover_off' });
  });

  it('a plain 429 stays a plain error', () => {
    expect(chatErrorAction(new BrainRequestError('busy', { status: 429 }))).toBeNull();
  });

  it('markFailoverDisabled flags an error without changing its class', () => {
    const err = markFailoverDisabled(new TransportError('down'));
    expect(err).toBeInstanceOf(TransportError);
    expect(chatErrorAction(err)).toEqual({ kind: 'failover_off' });
  });

  it('pickThenAuto with policy none rethrows the pick failure marked so it shows the SAME banner', async () => {
    const fallback = async () => ({ text: 'auto', toolCalls: [] }) as never;
    const thrown = await pickThenAuto(() => Promise.reject(new TransportError('down')), fallback, {}, undefined, {
      from: 'or/a', local: false, policy: { mode: 'none', candidates: [], notify: false },
    }).catch((e: unknown) => e);
    expect(thrown).toBeInstanceOf(TransportError);
    expect(chatErrorAction(thrown)).toEqual({ kind: 'failover_off' });
  });

  it('regression: an UNVERIFIED none (model surface unreadable) stops with the plain error, not the failover-off banner', async () => {
    const fallback = async () => ({ text: 'auto', toolCalls: [] }) as never;
    const thrown = await pickThenAuto(() => Promise.reject(new TransportError('down')), fallback, {}, undefined, {
      from: 'or/a', local: false, policy: { mode: 'none', candidates: [], notify: false, unverified: true },
    }).catch((e: unknown) => e);
    expect(thrown).toBeInstanceOf(TransportError);
    expect(chatErrorAction(thrown)).toBeNull();
  });
});
