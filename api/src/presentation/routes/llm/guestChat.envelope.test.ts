import { describe, expect, it } from 'vitest';
import { guestJsonEnvelope } from './guestChat';

describe('guestJsonEnvelope', () => {
  it('regression: a guest JSON answer names the guest ceiling it went upstream with (3,200 on a tool turn)', () => {
    const out = guestJsonEnvelope({ choices: [] }, { remaining: 4, limit: 10, maxTokens: 3_200 });
    expect(out._builderforce).toEqual({ guest: true, remaining: 4, limit: 10, maxTokens: 3_200 });
    expect(out.choices).toEqual([]);
  });

  it('keeps the old block when no ceiling was set', () => {
    expect(guestJsonEnvelope({}, { remaining: 4, limit: 10 })._builderforce).toEqual({ guest: true, remaining: 4, limit: 10 });
  });
});
