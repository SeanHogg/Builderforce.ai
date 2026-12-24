/** `browserKnowledgeIndex`: a stale pack selection is never silent, even when the host passes no `report`. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { KnowledgeClient } from '@builderforce/knowledge-client';
import { browserKnowledgeIndex, reportStaleKnowledgeSelection } from './prefetchPort';

function packOnlyClient(): KnowledgeClient {
  return {
    scopes: vi.fn(async () => [{ rootId: 'pack:docs', title: 'Docs', packs: [], kind: 'pack' as const, lastReviewedAt: '2026-11-02T00:00:00Z' }]),
    search: vi.fn(async () => []),
    graph: vi.fn(async () => null),
  } as unknown as KnowledgeClient;
}

afterEach(() => vi.restoreAllMocks());

describe('browserKnowledgeIndex — stale selection without a report sink', () => {
  it('regression: a selection whose packs are all gone is logged when no report is given', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const selection = `pack:gone-${Math.random().toString(36).slice(2)}`;
    await browserKnowledgeIndex(packOnlyClient(), { packIds: [selection] });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[1])).toContain(selection);
  });

  it('regression: a live selection logs nothing', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await browserKnowledgeIndex(packOnlyClient(), { packIds: ['pack:docs'] });
    expect(warn).not.toHaveBeenCalled();
  });

  it('the default reporter logs the error it is handed', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const error = new Error('stale');
    reportStaleKnowledgeSelection(error);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('stale pack selection'), error);
  });
});
