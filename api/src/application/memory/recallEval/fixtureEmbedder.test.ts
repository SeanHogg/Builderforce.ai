import { describe, expect, it } from 'vitest';
import { FIXTURE_EMBEDDER_VERSION, FIXTURE_EMBEDDING_DIMS, fixtureCosine, fixtureEmbed, fixtureTokens } from './fixtureEmbedder';

const norm = (v: Float64Array) => Math.sqrt(v.reduce((s, x) => s + x * x, 0));

describe('fixtureEmbedder', () => {
  it('is versioned and fixed-width', () => {
    expect(FIXTURE_EMBEDDER_VERSION).toBe('fixture-bow-v1');
    expect(fixtureEmbed('stripe webhooks')).toHaveLength(FIXTURE_EMBEDDING_DIMS);
  });

  it('is deterministic: the same text always gives the same vector', () => {
    expect(Array.from(fixtureEmbed('Invoices are idempotent per order'))).toEqual(Array.from(fixtureEmbed('Invoices are idempotent per order')));
  });

  it('L2-normalises a non-empty text and returns the zero vector for an empty one', () => {
    expect(norm(fixtureEmbed('money amounts are stored as integer cents'))).toBeCloseTo(1, 10);
    expect(norm(fixtureEmbed('  ...  '))).toBe(0);
  });

  it('tokenises case-insensitively on non-alphanumerics, so case and punctuation do not change the vector', () => {
    expect(fixtureTokens('Stripe-Webhook, RETRY!')).toEqual(['stripe', 'webhook', 'retry']);
    expect(fixtureCosine(fixtureEmbed('Stripe Webhook'), fixtureEmbed('stripe: webhook'))).toBeCloseTo(1, 10);
  });

  it('scores shared words above disjoint ones', () => {
    const q = fixtureEmbed('stripe webhook retries');
    expect(fixtureCosine(q, fixtureEmbed('retry failed stripe webhook events'))).toBeGreaterThan(fixtureCosine(q, fixtureEmbed('mobile deep links scheme')));
  });
});
