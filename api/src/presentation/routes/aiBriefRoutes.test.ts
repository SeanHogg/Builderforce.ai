import { beforeEach, describe, expect, it, vi } from 'vitest';

const reads = vi.hoisted(() => ({
  latest: vi.fn(),
  issueByDate: vi.fn(),
  issues: vi.fn(),
  library: vi.fn(),
}));
vi.mock('../../application/aiBrief/aiBriefReads', async (orig) => ({
  ...(await orig<typeof import('../../application/aiBrief/aiBriefReads')>()),
  aiBriefReadsFor: () => reads,
}));

import { InvalidCursorError } from '../../application/aiBrief/aiBriefReads';
import { createAiBriefRoutes } from './aiBriefRoutes';

const app = () => createAiBriefRoutes({} as never);
const issue = { date: '2026-12-04', headline: 'H', summary: 'S', publishedAt: '2026-12-04T09:00:00.000Z', items: [], recommendations: [] };

beforeEach(() => vi.clearAllMocks());

describe('GET /latest', () => {
  it('200 with the issue, no session needed', async () => {
    reads.latest.mockResolvedValue(issue);
    const res = await app().request('/latest');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(issue);
  });

  it('404 no_issue before the first issue exists', async () => {
    reads.latest.mockResolvedValue(null);
    const res = await app().request('/latest');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'no_issue' });
  });
});

describe('GET /issues/:date', () => {
  it('400 for a malformed or impossible date, without reading', async () => {
    for (const bad of ['today', '2026-13-01', '2026-02-30', '20261204']) {
      const res = await app().request(`/issues/${bad}`);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'invalid_date' });
    }
    expect(reads.issueByDate).not.toHaveBeenCalled();
  });

  it('404 for a date with no published issue', async () => {
    reads.issueByDate.mockResolvedValue(null);
    const res = await app().request('/issues/2026-01-01');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found' });
  });

  it('200 with the dated issue', async () => {
    reads.issueByDate.mockResolvedValue(issue);
    const res = await app().request('/issues/2026-12-04');
    expect(res.status).toBe(200);
    expect(reads.issueByDate).toHaveBeenCalledWith('2026-12-04');
  });
});

describe('GET /issues', () => {
  it('passes the cursor through and clamps the limit to 30', async () => {
    reads.issues.mockResolvedValue({ issues: [], nextCursor: null });
    const res = await app().request('/issues?cursor=abc&limit=999');
    expect(res.status).toBe(200);
    expect(reads.issues).toHaveBeenCalledWith({ cursor: 'abc', limit: 30 });
  });

  it('defaults the limit', async () => {
    reads.issues.mockResolvedValue({ issues: [], nextCursor: null });
    await app().request('/issues');
    expect(reads.issues).toHaveBeenCalledWith({ cursor: undefined, limit: 10 });
  });

  it('400 for a cursor that does not decode', async () => {
    reads.issues.mockRejectedValue(new InvalidCursorError());
    const res = await app().request('/issues?cursor=%25%25');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_cursor' });
  });

  it('lets an unexpected failure through as a server error', async () => {
    reads.issues.mockRejectedValue(new Error('db down'));
    const res = await app().request('/issues');
    expect(res.status).toBe(500);
  });
});

describe('GET /library', () => {
  it('400 for a category outside the radar vocabulary, without reading', async () => {
    const res = await app().request('/library?category=invented');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_category' });
    expect(reads.library).not.toHaveBeenCalled();
  });

  it('passes q, a valid category and cursor, and clamps the limit to 50', async () => {
    reads.library.mockResolvedValue({ items: [], nextCursor: null });
    const res = await app().request('/library?q=sparse%20attention&category=ai-security&cursor=c1&limit=500');
    expect(res.status).toBe(200);
    expect(reads.library).toHaveBeenCalledWith({ q: 'sparse attention', category: 'ai-security', cursor: 'c1', limit: 50 });
  });

  it('treats empty parameters as absent and defaults the limit', async () => {
    reads.library.mockResolvedValue({ items: [], nextCursor: null });
    await app().request('/library?q=&category=');
    expect(reads.library).toHaveBeenCalledWith({ q: undefined, category: undefined, cursor: undefined, limit: 20 });
  });

  it('400 for a cursor that does not decode', async () => {
    reads.library.mockRejectedValue(new InvalidCursorError());
    const res = await app().request('/library?cursor=bad');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_cursor' });
  });
});

describe('lazy brief trigger', () => {
  const executionCtx = { waitUntil: vi.fn(), passThroughOnException: vi.fn() };

  it('regression: the read never waits on the trigger (a trigger that never settles does not delay the response)', async () => {
    const waitUntil = vi.fn();
    const hanging = vi.fn(() => new Promise<void>(() => {}));
    reads.latest.mockResolvedValue(issue);
    const routes = createAiBriefRoutes({} as never, hanging);
    const res = await routes.request('/latest', {}, {}, { waitUntil, passThroughOnException: vi.fn() } as never);
    expect(res.status).toBe(200);
    expect(hanging).toHaveBeenCalledTimes(1);
    // The whole check is handed to the platform to finish after the response.
    expect(waitUntil).toHaveBeenCalledTimes(1);
  });

  it('regression: every public read calls the trigger with the env before serving', async () => {
    const trigger = vi.fn(async () => {});
    reads.latest.mockResolvedValue(issue);
    reads.issues.mockResolvedValue({ issues: [], nextCursor: null });
    reads.issueByDate.mockResolvedValue(issue);
    reads.library.mockResolvedValue({ items: [], nextCursor: null });
    const routes = createAiBriefRoutes({} as never, trigger);
    const env = { AUTH_CACHE_KV: undefined };

    for (const path of ['/latest', '/issues', '/issues/2026-12-04', '/library']) {
      expect((await routes.request(path, {}, env, executionCtx as never)).status).toBe(200);
    }
    expect(trigger).toHaveBeenCalledTimes(4);
    expect(trigger).toHaveBeenCalledWith(env);
  });

  it('a failing or absent trigger never changes the response', async () => {
    reads.latest.mockResolvedValue(issue);
    const throwing = createAiBriefRoutes({} as never, vi.fn(async () => { throw new Error('boom'); }));
    // A trigger that throws is reported, and the read is still served.
    expect((await throwing.request('/latest', {}, {}, executionCtx as never)).status).toBe(200);
    // No execution context in this request: the trigger still runs un-kept-alive (reported), the read is still served.
    expect((await throwing.request('/latest')).status).toBe(200);
    expect((await app().request('/latest', {}, {}, executionCtx as never)).status).toBe(200);
  });
});
