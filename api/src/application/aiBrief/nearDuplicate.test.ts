import { describe, expect, it } from 'vitest';
import {
  NEAR_DUPLICATE_THRESHOLD,
  findNearDuplicateIn,
  titleSimilarity,
  titleTokens,
  tokenizeRefs,
  tokenizeTitle,
} from './nearDuplicate';

describe('pre-tokenized helpers', () => {
  const refs = [
    { id: 'a', sourceKey: 'hf-blog', title: 'Google releases Gemma 4 open model family' },
    { id: 'blank', sourceKey: 's', title: 'the of a' },
  ];

  it('tokenizeTitle is the set of the significant tokens', () => {
    expect(tokenizeTitle('The New Llama.cpp: A Guide')).toEqual(new Set(['llama', 'cpp', 'guide']));
  });

  it('tokenizeRefs keeps each reference with its own token set, in order', () => {
    const tokenized = tokenizeRefs(refs);
    expect(tokenized.map((entry) => entry.ref.id)).toEqual(['a', 'blank']);
    expect(tokenized[0]!.tokens.has('gemma')).toBe(true);
    expect(tokenized[1]!.tokens.size).toBe(0);
  });

  it('findNearDuplicateIn matches a token set against a pre-tokenized pool, skipping empty references and empty titles', () => {
    const pool = tokenizeRefs(refs);
    expect(findNearDuplicateIn(tokenizeTitle('Google releases Gemma 4 open model family!'), pool)?.id).toBe('a');
    expect(findNearDuplicateIn(new Set(), pool)).toBeNull();
    expect(findNearDuplicateIn(tokenizeTitle('Unrelated quantization story'), pool)).toBeNull();
  });
});

describe('titleTokens', () => {
  it('lower-cases, drops stopwords and single characters', () => {
    expect(titleTokens('The New Llama.cpp: A Guide to GGUF!')).toEqual(['llama', 'cpp', 'guide', 'gguf']);
  });
});

describe('titleSimilarity', () => {
  it('is 1 for the same significant words in any order and 0 for disjoint titles', () => {
    expect(titleSimilarity('OpenAI releases GPT-6', 'GPT-6 releases OpenAI')).toBe(1);
    expect(titleSimilarity('Quantization advances', 'Browser runtimes')).toBe(0);
  });

  it('is 0 when either title has no significant token', () => {
    expect(titleSimilarity('the a an', 'Real title')).toBe(0);
  });
});

describe('findNearDuplicateIn', () => {
  const refs = [
    { id: 'a', sourceKey: 'hf-blog', title: 'Google releases Gemma 4 open model family' },
    { id: 'b', sourceKey: 'metr', title: 'Measuring autonomy of frontier agents' },
  ];
  const findNearDuplicate = <T extends { id: string; sourceKey: string; title: string }>(title: string, pool: readonly T[], threshold?: number) =>
    findNearDuplicateIn(tokenizeTitle(title), tokenizeRefs(pool), threshold);

  it('finds the same story reported by another source under a slightly different title', () => {
    expect(NEAR_DUPLICATE_THRESHOLD).toBe(0.8);
    expect(findNearDuplicate('Google releases Gemma 4 open model family!', refs)?.id).toBe('a');
    expect(findNearDuplicate('Google releases the Gemma 4 open model family', refs)?.id).toBe('a');
  });

  it('does not merge different stories or titles without usable tokens', () => {
    expect(findNearDuplicate('Google releases Gemma 4 licence update', refs)).toBeNull();
    expect(findNearDuplicate('the of a', refs)).toBeNull();
  });

  it('returns the closest of several matches', () => {
    const pool = [
      { id: 'near', sourceKey: 's', title: 'alpha beta gamma delta epsilon' },
      { id: 'exact', sourceKey: 's', title: 'alpha beta gamma delta epsilon zeta' },
    ];
    expect(findNearDuplicate('alpha beta gamma delta epsilon zeta', pool, 0.8)?.id).toBe('exact');
  });
});
