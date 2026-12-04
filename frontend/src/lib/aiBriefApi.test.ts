// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const transport = vi.hoisted(() => ({ apiRequest: vi.fn() }));

vi.mock('./apiClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./apiClient')>()),
  apiRequest: transport.apiRequest,
}));

import { ApiRequestError } from './apiClient';
import { briefQueryString, getBrief, getLatestBrief, listBriefs, searchBriefLibrary } from './aiBriefApi';

describe('briefQueryString', () => {
  it('omits empty and undefined values and encodes the rest', () => {
    expect(briefQueryString({ q: 'local llm', category: undefined, cursor: '', limit: 20 })).toBe('?q=local+llm&limit=20');
  });

  it('is empty when there is nothing to send', () => {
    expect(briefQueryString({ q: undefined })).toBe('');
  });
});

describe('aiBriefApi', () => {
  beforeEach(() => { transport.apiRequest.mockReset(); });

  it('regression: a 404 on latest resolves to null instead of throwing', async () => {
    transport.apiRequest.mockRejectedValue(new ApiRequestError('no_issue', 404));
    await expect(getLatestBrief()).resolves.toBeNull();
  });

  it('resolves a 404 on a dated issue to null', async () => {
    transport.apiRequest.mockRejectedValue(new ApiRequestError('missing', 404));
    await expect(getBrief('2026-12-04')).resolves.toBeNull();
  });

  it('reads the issue path unauthenticated and treats 404 as expected', async () => {
    transport.apiRequest.mockResolvedValue({ date: '2026-12-04' });
    await getBrief('2026-12-04');
    expect(transport.apiRequest).toHaveBeenCalledWith('/api/ai-brief/issues/2026-12-04', { auth: 'none', expectedErrors: [404] });
  });

  it('throws every other failure unchanged', async () => {
    const failure = new ApiRequestError('boom', 500);
    transport.apiRequest.mockRejectedValue(failure);
    await expect(getLatestBrief()).rejects.toBe(failure);
  });

  it('builds the archive query from the cursor and limit', async () => {
    transport.apiRequest.mockResolvedValue({ issues: [], nextCursor: null });
    await listBriefs('abc', 30);
    expect(transport.apiRequest.mock.calls[0][0]).toBe('/api/ai-brief/issues?cursor=abc&limit=30');
  });

  it('returns an empty archive when the API has none', async () => {
    transport.apiRequest.mockRejectedValue(new ApiRequestError('missing', 404));
    await expect(listBriefs()).resolves.toEqual({ issues: [], nextCursor: null });
  });

  it('builds the library query from a string, trimmed', async () => {
    transport.apiRequest.mockResolvedValue({ items: [], nextCursor: null });
    await searchBriefLibrary('  wasm  ');
    expect(transport.apiRequest.mock.calls[0][0]).toBe('/api/ai-brief/library?q=wasm');
  });

  it('builds the library query from filters', async () => {
    transport.apiRequest.mockResolvedValue({ items: [], nextCursor: null });
    await searchBriefLibrary({ q: 'agents', category: 'agentic-ai', cursor: 'c1', limit: 20 });
    expect(transport.apiRequest.mock.calls[0][0]).toBe('/api/ai-brief/library?q=agents&category=agentic-ai&cursor=c1&limit=20');
  });
});
