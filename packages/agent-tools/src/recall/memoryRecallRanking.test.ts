import { afterEach, describe, expect, it, vi } from 'vitest';
import { rankMemoryArms } from './memoryRecallRanking.js';
import { rankRecallCandidates, type RecalledRow } from './recallFixture.js';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 0, 1);

function row(over: Partial<RecalledRow> & { key: string; scopeKind: string }): RecalledRow {
  return {
    id: `scoped:${over.scopeKind}:${over.key}`,
    content: `${over.key} content`,
    origin: 'agent',
    expiresAt: null,
    vectorScore: 0,
    importance: 0.5,
    updatedAt: new Date(T0),
    ...over,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('rankRecallCandidates', () => {
  it('ranks against the injected clock, so the same input and now give the same order', () => {
    const old = row({ key: 'old-important', scopeKind: 'tenant', importance: 0.9, updatedAt: new Date(T0 - 400 * DAY) });
    const fresh = row({ key: 'fresh-plain', scopeKind: 'tenant', importance: 0.5, updatedAt: new Date(T0) });
    const atT0 = rankRecallCandidates({ vector: [], text: [old, fresh], now: T0 });
    expect(atT0.map((c) => c.key)).toEqual(['fresh-plain', 'old-important']);
    expect(rankRecallCandidates({ vector: [], text: [old, fresh], now: T0 })).toEqual(atT0);
    // Measured from the day the old fact was written, both are age 0: importance alone decides.
    const atOld = rankRecallCandidates({ vector: [], text: [old, fresh], now: T0 - 400 * DAY });
    expect(atOld.map((c) => c.key)).toEqual(['old-important', 'fresh-plain']);
  });

  it('keeps the NARROWEST scope of a key, at the position its best-ranked copy held', () => {
    const tenantDefault = row({ key: 'deploy-window', scopeKind: 'tenant', importance: 1 });
    const ticketOverride = row({ key: 'deploy-window', scopeKind: 'ticket', importance: 0.1 });
    const other = row({ key: 'other', scopeKind: 'tenant', importance: 0.5 });
    const ranked = rankRecallCandidates({ vector: [], text: [tenantDefault, other, ticketOverride], now: T0 });
    expect(ranked.map((c) => [c.key, c.scope])).toEqual([['deploy-window', 'ticket'], ['other', 'tenant']]);
    expect(ranked[0]?.row.content).toBe(ticketOverride.content);
  });

  it('fuses a row both arms found into one candidate', () => {
    const both = row({ key: 'both', scopeKind: 'tenant', vectorScore: 0.8 });
    const ranked = rankRecallCandidates({ vector: [both], text: [both], now: T0 });
    expect(ranked).toHaveLength(1);
    expect(ranked[0]?.score).toBeGreaterThan(0);
  });
});

describe('rankMemoryArms', () => {
  it('regression: a caller that passes no clock still ranks against the wall clock', () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    const rows = [
      row({ key: 'a', scopeKind: 'tenant', importance: 0.9, updatedAt: new Date(T0 - 300 * DAY) }),
      row({ key: 'b', scopeKind: 'tenant', importance: 0.4, updatedAt: new Date(T0 - 1 * DAY) }),
    ];
    expect(rankMemoryArms([], rows)).toEqual(rankMemoryArms([], rows, T0));
  });
});

it('keeps the 90-day default and supports a caller-supplied half-life', () => {
  const old = row({ key: 'old', scopeKind: 'tenant', updatedAt: new Date(T0 - 90 * DAY) });
  const score = (halfLifeDays?: number) => rankMemoryArms([], [old], T0, undefined, { halfLifeDays })[0]!.score;
  expect(score()).toEqual(score(90));
  expect(score(45)).toBeCloseTo(score() / 2);
});
