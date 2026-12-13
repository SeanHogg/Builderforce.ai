import { describe, expect, it } from 'vitest';
import { dedupeAcrossRounds, type ReviewRound } from './shipReviewGate';

const round = (findings: string[], advisories?: string[]) =>
  ({ verdict: { findings, ...(advisories ? { advisories } : {}) } }) as unknown as ReviewRound;

describe('dedupeAcrossRounds', () => {
  it('regression: blocking findings dedupe case- and whitespace-insensitively, oldest spelling kept', () => {
    const out = dedupeAcrossRounds(
      [round(['Null  check missing', '']), round(['null check missing', 'Other'])],
      (r) => r.verdict.findings,
      (f) => f.toLowerCase().replace(/\s+/g, ' ').trim(),
    );
    expect(out).toEqual(['Null  check missing', 'Other']);
  });

  it('regression: advisories dedupe exactly and tolerate rounds without any', () => {
    const out = dedupeAcrossRounds([round([], ['a', 'b']), round([]), round([], ['a', 'c'])], (r) => r.verdict.advisories ?? [], (a) => a);
    expect(out).toEqual(['a', 'b', 'c']);
  });
});
