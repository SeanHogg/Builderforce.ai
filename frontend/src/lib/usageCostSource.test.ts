import { describe, expect, it } from 'vitest';
import en from '@/i18n/messages/en.json';
import de from '@/i18n/messages/de.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import zh from '@/i18n/messages/zh.json';
import { costSourceNotes, type CostSourceNoteKey } from './usageCostSource';

describe('costSourceNotes', () => {
  it('states billed costs when every priced request was billed by the vendor', () => {
    expect(costSourceNotes([{ costSource: 'billed', requests: 4, costUsd: 1 }])).toEqual([{ key: 'costSourceBilled' }]);
  });

  it('states estimated costs when nothing was billed, including windows with no sourced rows', () => {
    expect(costSourceNotes([{ costSource: 'estimated', requests: 2, costUsd: 1 }])).toEqual([{ key: 'costSourceEstimated' }]);
    expect(costSourceNotes([])).toEqual([{ key: 'costSourceEstimated' }]);
    expect(costSourceNotes(undefined)).toEqual([{ key: 'costSourceEstimated' }]);
  });

  it('states the billed share when billed and estimated requests are mixed', () => {
    expect(costSourceNotes([
      { costSource: 'billed', requests: 3, costUsd: 1 },
      { costSource: 'estimated', requests: 7, costUsd: 1 },
    ])).toEqual([{ key: 'costSourceMixed', values: { billed: 3, total: 10 } }]);
  });

  it('adds an unpriced note, so a $0 is never read as free', () => {
    expect(costSourceNotes([
      { costSource: 'estimated', requests: 5, costUsd: 1 },
      { costSource: 'unpriced', requests: 2, costUsd: 0 },
    ])).toEqual([{ key: 'costSourceEstimated' }, { key: 'costSourceUnpriced', values: { count: 2 } }]);
  });

  it('every note key resolves in every locale', () => {
    const keys: CostSourceNoteKey[] = ['costSourceBilled', 'costSourceEstimated', 'costSourceMixed', 'costSourceUnpriced'];
    for (const catalog of [en, de, es, fr, zh]) {
      const llmUsage = (catalog as { llmUsage: Record<string, string> }).llmUsage;
      for (const key of keys) expect(llmUsage[key], key).toEqual(expect.any(String));
    }
  });
});
