import { describe, expect, it, vi } from 'vitest';
import { knowledgeIntentFromQuery } from '@builderforce/agent-tools/prefetch';
import { decodeViewSpec, type ViewSpec } from '@builderforce/agent-tools/knowledge';
import { KNOWLEDGE_VIEW_PARAM, knowledgeViewFromQuery, knowledgeViewHref } from './knowledgeChipRoute';
import { openKnowledgeView } from './openKnowledgeView';

const SPEC: ViewSpec = { title: 'Who owns billing', view: 'map', select: 'src:r::billing/invoice.ts', colourBy: 'owner', pieces: [] };

describe('openKnowledgeView', () => {
  it('navigates to the project knowledge surface with the encoded spec', () => {
    const navigate = vi.fn();
    expect(openKnowledgeView(SPEC, 7, navigate)).toBe(true);
    const href = navigate.mock.calls[0]![0] as string;
    expect(href.startsWith('/projects/7?')).toBe(true);
    const search = href.slice(href.indexOf('?'));
    expect(new URLSearchParams(search).get('surface')).toBe('knowledge');
    expect(decodeViewSpec(new URLSearchParams(search).get(KNOWLEDGE_VIEW_PARAM)!)).toEqual(SPEC);
    expect(knowledgeViewFromQuery(search)).toEqual(SPEC);
  });

  it('opens nothing without a project', () => {
    const navigate = vi.fn();
    expect(openKnowledgeView(SPEC, null, navigate)).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('regression: existing intents are unchanged, and a hand-edited view is no view', () => {
    const search = knowledgeViewHref(1, SPEC).split('?')[1]!;
    expect(knowledgeIntentFromQuery(search)).toEqual({ focus: ['src:r::billing/invoice.ts'], review: false });
    expect(knowledgeViewFromQuery('')).toBeUndefined();
    expect(knowledgeViewFromQuery(`?${KNOWLEDGE_VIEW_PARAM}=%7Bnope`)).toBeUndefined();
    expect(knowledgeIntentFromQuery('?surface=knowledge')).toEqual({ focus: [], review: false });
  });
});
