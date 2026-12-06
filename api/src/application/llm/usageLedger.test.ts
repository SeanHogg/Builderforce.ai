import { describe, expect, it } from 'vitest';
import {
  storedIdempotencyKey,
  computeCostMillicents,
  clampTokenCount,
  sanitizeUsage,
  computeRecordedCostMillicents,
  resolveUsageDatabase,
} from './usageLedger';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

describe('resolveUsageDatabase', () => {
  const applicationDb = { kind: 'application' } as unknown as Db;
  const transactionalDb = { kind: 'transactional' } as unknown as Db;

  it('reads usage from the transactional ledger when production isolates it', () => {
    const env = {
      NEON_DATABASE_URL: 'postgres://application',
      NEON_TRANSACTIONAL_DATABASE_URL: 'postgres://transactional',
    } as Env;
    const builtFor: Env[] = [];

    const selected = resolveUsageDatabase(env, applicationDb, (receivedEnv) => {
      builtFor.push(receivedEnv);
      return transactionalDb;
    });

    expect(selected).toBe(transactionalDb);
    expect(builtFor).toEqual([env]);
  });

  it('keeps local and staged reads on the application database without the ledger binding', () => {
    const env = { NEON_DATABASE_URL: 'postgres://application' } as Env;
    let built = false;

    const selected = resolveUsageDatabase(env, applicationDb, () => {
      built = true;
      return transactionalDb;
    });

    expect(selected).toBe(applicationDb);
    expect(built).toBe(false);
  });

  it('treats a whitespace-only ledger binding as absent', () => {
    const env = {
      NEON_DATABASE_URL: 'postgres://application',
      NEON_TRANSACTIONAL_DATABASE_URL: '   ',
    } as Env;

    expect(resolveUsageDatabase(env, applicationDb, () => transactionalDb)).toBe(applicationDb);
  });
});

describe('regression: the premium surcharge is gone — the recorded cost is the metered cost only', () => {
  const usage = { promptTokens: 1000, completionTokens: 500, totalTokens: 1500 };
  const pricing = { prompt: 1e-6, completion: 2e-6 };

  it('records exactly the metered token cost for a managed-key call', () => {
    expect(computeRecordedCostMillicents(pricing, usage, false)).toBe(200);
  });

  it('records zero for a call the tenant key paid', () => {
    expect(computeRecordedCostMillicents(pricing, usage, true)).toBe(0);
  });
});

describe('computeCostMillicents', () => {
  // $1/1M input ($1e-6/token), $2/1M output ($2e-6/token).
  const pricing = { prompt: 1e-6, completion: 2e-6 };

  it('prices plain prompt + completion tokens (millicents)', () => {
    // 1000 in * 1e-6 = $0.001; 500 out * 2e-6 = $0.001; total $0.002 = 200 mc.
    expect(computeCostMillicents(pricing, { promptTokens: 1000, completionTokens: 500, totalTokens: 1500 })).toBe(200);
  });

  it('applies the cache-read (0.1x) and cache-creation (1.25x) discounts', () => {
    // promptTokens=1000 = 200 full + 600 cacheRead + 200 cacheCreation.
    // full:   200 * 1e-6            = 0.0002
    // read:   600 * 1e-6 * 0.1      = 0.00006
    // create: 200 * 1e-6 * 1.25     = 0.00025
    // out:    100 * 2e-6            = 0.0002
    // total = 0.00071 USD = 71 millicents.
    const cost = computeCostMillicents(pricing, {
      promptTokens: 1000, completionTokens: 100, totalTokens: 1100,
      cacheReadTokens: 600, cacheCreationTokens: 200,
    });
    expect(cost).toBe(71);
  });

  it('returns 0 when the model has no catalog pricing', () => {
    expect(computeCostMillicents(undefined, { promptTokens: 1000, completionTokens: 1000, totalTokens: 2000 })).toBe(0);
  });

  it('never goes negative when cache tokens exceed the prompt count', () => {
    // Defensive: cacheRead+cacheCreation > promptTokens → full prompt floors at 0.
    const cost = computeCostMillicents(pricing, {
      promptTokens: 100, completionTokens: 0, totalTokens: 100,
      cacheReadTokens: 80, cacheCreationTokens: 80,
    });
    expect(cost).toBeGreaterThanOrEqual(0);
  });
});

describe('clampTokenCount — bad token values never reach the ledger', () => {
  it('passes a clean non-negative integer through unchanged', () => {
    expect(clampTokenCount(0)).toBe(0);
    expect(clampTokenCount(1500)).toBe(1500);
  });

  it('floors NaN / Infinity / -Infinity / null / undefined to 0 (would poison SUM())', () => {
    expect(clampTokenCount(Number.NaN)).toBe(0);
    expect(clampTokenCount(Number.POSITIVE_INFINITY)).toBe(0);
    expect(clampTokenCount(Number.NEGATIVE_INFINITY)).toBe(0);
    expect(clampTokenCount(null)).toBe(0);
    expect(clampTokenCount(undefined)).toBe(0);
  });

  it('clamps a negative to 0 and truncates a fractional count to an integer', () => {
    expect(clampTokenCount(-3)).toBe(0);
    expect(clampTokenCount(12.9)).toBe(12);
  });
});

describe('sanitizeUsage — every token field is clamped, cache-absence preserved', () => {
  it('clamps the required fields and keeps a clean record intact', () => {
    expect(sanitizeUsage({ promptTokens: 100, completionTokens: 50, totalTokens: 150 })).toEqual({
      promptTokens: 100, completionTokens: 50, totalTokens: 150,
    });
  });

  it('replaces NaN/negative token fields with 0', () => {
    expect(
      sanitizeUsage({ promptTokens: Number.NaN, completionTokens: -10, totalTokens: Number.POSITIVE_INFINITY }),
    ).toEqual({ promptTokens: 0, completionTokens: 0, totalTokens: 0 });
  });

  it('does NOT invent cache fields when absent, but clamps them when present', () => {
    // absent → stays absent (an upstream with no cache breakdown is not recorded as explicit 0)
    expect(sanitizeUsage({ promptTokens: 1, completionTokens: 1, totalTokens: 2 })).not.toHaveProperty('cacheReadTokens');
    // present-but-bad → clamped to a number
    expect(
      sanitizeUsage({ promptTokens: 1, completionTokens: 1, totalTokens: 2, cacheReadTokens: Number.NaN, cacheCreationTokens: -5 }),
    ).toMatchObject({ cacheReadTokens: 0, cacheCreationTokens: 0 });
  });
});

describe('storedIdempotencyKey — the sync prefix is reserved for the sync importer', () => {
  it('drops a gateway caller key that claims the sync prefix, so its row is still written and billed', () => {
    expect(storedIdempotencyKey('sync-usage:x', false)).toBeNull();
    expect(storedIdempotencyKey('client-key-1', false)).toBe('client-key-1');
  });
  it('keeps only sync keys on a sync import', () => {
    expect(storedIdempotencyKey('sync-usage:abc', true)).toBe('sync-usage:abc');
    expect(storedIdempotencyKey('client-key-1', true)).toBeNull();
  });
  it('drops a key the column cannot hold rather than failing the insert', () => {
    expect(storedIdempotencyKey('k'.repeat(129), false)).toBeNull();
    expect(storedIdempotencyKey('', false)).toBeNull();
  });
});
