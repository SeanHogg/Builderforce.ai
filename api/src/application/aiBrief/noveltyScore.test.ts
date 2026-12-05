import { describe, expect, it } from 'vitest';
import {
  EMPTY_FREQUENCIES,
  MIN_DOCS_FOR_RARITY,
  buildDocumentFrequenciesFromTokens,
  noveltyScore,
  titleRarity,
} from './noveltyScore';
import { tokenizeTitle } from './nearDuplicate';

/** The frequencies of some titles: tokenized once each, the way the assess stage builds them. */
const buildDocumentFrequencies = (titles: readonly string[]) => buildDocumentFrequenciesFromTokens(titles.map(tokenizeTitle));

const NOW = new Date('2026-12-05T12:00:00Z');
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000).toISOString();

/** 30 library titles all about agents, so "agents" is common and "photonic" is unseen. */
const library = Array.from({ length: 30 }, (_, i) => `Agents benchmark report ${i}`);
const freqs = buildDocumentFrequencies(library);

describe('buildDocumentFrequencies', () => {
  it('counts each term once per title', () => {
    const built = buildDocumentFrequencies(['agents agents agents', 'agents rule']);
    expect(built.docCount).toBe(2);
    expect(built.df.get('agents')).toBe(2);
    expect(built.df.get('rule')).toBe(1);
  });
});

describe('buildDocumentFrequenciesFromTokens', () => {
  it('regression: builds from already-tokenized titles to exactly what the title-based builder gives', () => {
    const titles = ['Agents benchmark report', 'Agents memory rule', 'Photonic interconnect'];
    const fromTitles = buildDocumentFrequencies(titles);
    const fromTokens = buildDocumentFrequenciesFromTokens(titles.map((title) => new Set(title.toLowerCase().split(' '))));
    expect(fromTokens.docCount).toBe(fromTitles.docCount);
    expect(fromTokens.df.get('agents')).toBe(2);
    expect(fromTokens.df.get('photonic')).toBe(fromTitles.df.get('photonic'));
  });

  it('counts a term once per token set and is empty for no sets', () => {
    expect(buildDocumentFrequenciesFromTokens([])).toEqual({ docCount: 0, df: new Map() });
    expect(buildDocumentFrequenciesFromTokens([new Set(['a1', 'b2']), new Set(['a1'])]).df.get('a1')).toBe(2);
  });
});

describe('titleRarity', () => {
  it('is higher for terms the library has not seen than for terms it is full of', () => {
    expect(titleRarity('Photonic interconnect breakthrough', freqs)).toBeGreaterThan(titleRarity('Agents benchmark report', freqs));
    expect(titleRarity('Photonic interconnect breakthrough', freqs)).toBeLessThanOrEqual(1);
  });

  it('is 0 with no library or no usable terms', () => {
    expect(titleRarity('Anything', EMPTY_FREQUENCIES)).toBe(0);
    expect(titleRarity('the of a', freqs)).toBe(0);
  });
});

describe('noveltyScore', () => {
  const base = { title: 'Photonic interconnect breakthrough', corroborations: 0, now: NOW, freqs };

  it('scores recency in steps: <24h > <72h > <7d > older', () => {
    const at = (hours: number) => noveltyScore({ ...base, publishedAt: hoursAgo(hours) });
    expect(at(2)).toBeGreaterThan(at(48));
    expect(at(48)).toBeGreaterThan(at(100));
    expect(at(100)).toBeGreaterThan(at(400));
  });

  it('adds one per corroborating source up to two, and clamps at 5', () => {
    const none = noveltyScore({ ...base, publishedAt: hoursAgo(200) });
    expect(noveltyScore({ ...base, publishedAt: hoursAgo(200), corroborations: 1 })).toBe(none + 1);
    expect(noveltyScore({ ...base, publishedAt: hoursAgo(200), corroborations: 9 })).toBe(none + 2);
    expect(noveltyScore({ ...base, publishedAt: hoursAgo(1), corroborations: 9 })).toBe(5);
  });

  it('rewards rare title terms over common ones, once the library is big enough', () => {
    const rare = noveltyScore({ ...base, publishedAt: hoursAgo(200) });
    const common = noveltyScore({ ...base, title: 'Agents benchmark report', publishedAt: hoursAgo(200) });
    expect(rare).toBeGreaterThan(common);
  });

  it('gives a neutral rarity point on a library smaller than the minimum', () => {
    expect(MIN_DOCS_FOR_RARITY).toBe(20);
    const small = buildDocumentFrequencies(['one', 'two']);
    expect(noveltyScore({ ...base, freqs: small, publishedAt: hoursAgo(400) })).toBe(1);
  });

  it('treats a missing or unparseable date as one recency point', () => {
    expect(noveltyScore({ ...base, freqs: EMPTY_FREQUENCIES, publishedAt: null })).toBe(2);
    expect(noveltyScore({ ...base, freqs: EMPTY_FREQUENCIES, publishedAt: 'garbage' })).toBe(2);
  });
});
