import { describe, expect, it } from 'vitest';
import type { BriefItemDto, BriefRecommendationDto } from '@builderforce/ai-brief-contract';
import { buildBriefRecommendationsPrompt, resolveBriefRecommendations } from './briefRecommendationsPrompt';

const item = (id: string, overrides: Partial<BriefItemDto> = {}): BriefItemDto => ({
  id,
  url: `https://${id}.example`,
  title: `Item ${id.toUpperCase()}`,
  summary: `Summary ${id.toUpperCase()}`,
  whyItMatters: `Why ${id.toUpperCase()}`,
  ...overrides,
}) as BriefItemDto;

const rec = (rank: number, title: string, itemIds: string[], rationale = `Rationale ${rank}`): BriefRecommendationDto => ({
  rank, title, rationale, itemIds,
});

const labels = {
  intro: 'INTRO',
  rank: (rank: number) => `#${rank}`,
  basedOn: 'Based on:',
  whyItMatters: 'Why:',
};

describe('resolveBriefRecommendations', () => {
  it('orders the recommendations by rank', () => {
    const resolved = resolveBriefRecommendations([rec(3, 'C', []), rec(1, 'A', []), rec(2, 'B', [])], []);
    expect(resolved.map(({ rec: r }) => r.rank)).toEqual([1, 2, 3]);
  });

  it('resolves cited ids to items in citation order and skips unknown ids', () => {
    const items = [item('a'), item('b')];
    const [resolved] = resolveBriefRecommendations([rec(1, 'A', ['b', 'missing', 'a'])], items);
    expect(resolved.refs.map((ref) => ref.id)).toEqual(['b', 'a']);
  });

  it('does not reorder the caller\'s array', () => {
    const recommendations = [rec(2, 'B', []), rec(1, 'A', [])];
    resolveBriefRecommendations(recommendations, []);
    expect(recommendations.map((r) => r.rank)).toEqual([2, 1]);
  });

  it('regression: the rendered section\'s refs still skip ids that are not in the issue', () => {
    const [resolved] = resolveBriefRecommendations([rec(1, 'A', ['gone', 'also-gone'])], [item('a')]);
    expect(resolved.refs).toEqual([]);
  });
});

describe('buildBriefRecommendationsPrompt', () => {
  it('renders the intro and each recommendation with its sources, in rank order', () => {
    const prompt = buildBriefRecommendationsPrompt(
      {
        recommendations: [rec(2, 'Second', ['b', 'unknown']), rec(1, 'First', ['a'])],
        items: [item('a'), item('b')],
      },
      labels,
    );
    expect(prompt).toBe([
      'INTRO',
      '',
      '## #1 First',
      'Rationale 1',
      '',
      'Based on:',
      '- Item A (https://a.example)',
      '  Summary A',
      '  Why: Why A',
      '',
      '## #2 Second',
      'Rationale 2',
      '',
      'Based on:',
      '- Item B (https://b.example)',
      '  Summary B',
      '  Why: Why B',
    ].join('\n'));
  });

  it('omits the based-on block when no cited item is in the issue', () => {
    const prompt = buildBriefRecommendationsPrompt(
      { recommendations: [rec(1, 'Only', ['missing'])], items: [item('a')] },
      labels,
    );
    expect(prompt).toBe('INTRO\n\n## #1 Only\nRationale 1');
    expect(prompt).not.toContain('Based on:');
  });

  it('omits empty summary and why-it-matters lines', () => {
    const prompt = buildBriefRecommendationsPrompt(
      {
        recommendations: [rec(1, 'Only', ['a', 'b'])],
        items: [item('a', { summary: '', whyItMatters: '  ' }), item('b', { summary: 'Summary B', whyItMatters: '' })],
      },
      labels,
    );
    expect(prompt).toBe([
      'INTRO',
      '',
      '## #1 Only',
      'Rationale 1',
      '',
      'Based on:',
      '- Item A (https://a.example)',
      '- Item B (https://b.example)',
      '  Summary B',
    ].join('\n'));
    expect(prompt).not.toMatch(/[ \t]$/m);
  });
});
