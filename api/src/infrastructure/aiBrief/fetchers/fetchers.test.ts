import { describe, expect, it, vi } from 'vitest';
import type { FetchContext } from '../../../application/aiBrief/briefPorts';
import { BRIEF_SOURCES, BRIEF_SOURCE_KINDS, type BriefSource } from '../../../application/aiBrief/briefSources';
import { BRIEF_USER_AGENT } from './briefHttp';
import { FETCHERS_BY_KIND } from './index';
import { canonicalArxivUrl } from './arxiv';
import { githubSearchUrl } from './githubSearch';

const NOW = new Date('2026-12-04T09:00:00Z');

function ctxReturning(body: string | object, init: ResponseInit = { status: 200 }) {
  const fetchFn = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
    new Response(typeof body === 'string' ? body : JSON.stringify(body), init),
  );
  const ctx: FetchContext = { fetchFn: fetchFn as unknown as typeof fetch, signal: new AbortController().signal, now: NOW };
  return { ctx, fetchFn };
}

const source = (overrides: Partial<BriefSource> & Pick<BriefSource, 'kind'>): BriefSource => ({
  key: 'k', label: 'K', group: 'research', url: 'https://feed.test/x', homepage: 'https://feed.test', ...overrides,
});

describe('registry and fetchers', () => {
  it('has a fetcher for every source kind and every source row uses a known kind', () => {
    for (const kind of BRIEF_SOURCE_KINDS) expect(typeof FETCHERS_BY_KIND[kind]).toBe('function');
    for (const row of BRIEF_SOURCES) expect(BRIEF_SOURCE_KINDS).toContain(row.kind);
    expect(new Set(BRIEF_SOURCES.map((row) => row.key)).size).toBe(BRIEF_SOURCES.length);
  });

  it('lists the seventeen starting sources (arXiv cs.AI / cs.LG / cs.CL count as three)', () => {
    expect(BRIEF_SOURCES).toHaveLength(17);
  });

  it('sends the generic bot User-Agent and the per-source abort signal', async () => {
    const { ctx, fetchFn } = ctxReturning('<rss></rss>');
    await FETCHERS_BY_KIND.rss(source({ kind: 'rss' }), ctx);
    const init = fetchFn.mock.calls[0]![1]!;
    expect((init.headers as Record<string, string>)['User-Agent']).toBe(BRIEF_USER_AGENT);
    expect(BRIEF_USER_AGENT).toBe('BuilderforceBriefBot/1.0');
    expect(init.signal).toBe(ctx.signal);
  });

  it('throws with the status when a source answers an error', async () => {
    const { ctx } = ctxReturning('nope', { status: 503 });
    await expect(FETCHERS_BY_KIND.rss(source({ kind: 'rss' }), ctx)).rejects.toThrow('feed.test responded 503');
  });
});

describe('rss fetcher', () => {
  const rss = `<rss><channel>
    <item><title>Post
      one</title><link>https://blog.test/one</link><pubDate>Wed, 03 Dec 2026 10:00:00 GMT</pubDate>
      <description><![CDATA[<p>About <b>one</b>.</p>]]></description></item>
    <item><title>No link</title></item>
  </channel></rss>`;

  it('maps feed items through parseFeed (published + summary) and drops linkless ones', async () => {
    const { ctx } = ctxReturning(rss);
    expect(await FETCHERS_BY_KIND.rss(source({ kind: 'rss' }), ctx)).toEqual([
      { url: 'https://blog.test/one', title: 'Post one', publishedAt: '2026-12-03T10:00:00.000Z', summary: 'About one .' },
    ]);
  });

  it('reads Atom feeds too', async () => {
    const atom = `<feed><entry><title>Atom</title><id>a</id><link rel="alternate" href="https://blog.test/a"/>
      <published>2026-12-02T00:00:00Z</published><summary>Short.</summary></entry></feed>`;
    const { ctx } = ctxReturning(atom);
    expect(await FETCHERS_BY_KIND.rss(source({ kind: 'rss' }), ctx)).toEqual([
      { url: 'https://blog.test/a', title: 'Atom', publishedAt: '2026-12-02T00:00:00.000Z', summary: 'Short.' },
    ]);
  });
});

describe('arxiv fetcher', () => {
  const atom = `<feed xmlns="http://www.w3.org/2005/Atom">
    <entry>
      <id>http://arxiv.org/abs/2412.01234v2</id>
      <title>Sparse   Attention
        at Scale</title>
      <summary>We show a result.</summary>
      <published>2026-12-03T17:00:00Z</published>
      <link href="http://arxiv.org/abs/2412.01234v2" rel="alternate" type="text/html"/>
      <link title="pdf" href="http://arxiv.org/pdf/2412.01234v2" rel="related" type="application/pdf"/>
    </entry></feed>`;

  it('returns the version-less https abstract url with a one-line title', async () => {
    const { ctx } = ctxReturning(atom);
    const [paper] = await FETCHERS_BY_KIND.arxiv(source({ kind: 'arxiv' }), ctx);
    expect(paper).toEqual({
      url: 'https://arxiv.org/abs/2412.01234',
      title: 'Sparse Attention at Scale',
      publishedAt: '2026-12-03T17:00:00.000Z',
      summary: 'We show a result.',
    });
  });

  it('canonicalises versions and schemes only on abs links', () => {
    expect(canonicalArxivUrl('http://arxiv.org/abs/2412.01234v12')).toBe('https://arxiv.org/abs/2412.01234');
    expect(canonicalArxivUrl('http://arxiv.org/abs/hep-th/9901001v1')).toBe('https://arxiv.org/abs/hep-th/9901001');
    expect(canonicalArxivUrl('https://example.test/v2')).toBe('https://example.test/v2');
  });
});

describe('hf-daily-papers fetcher', () => {
  it('maps the paper id to a papers url and prefers the paper fields', async () => {
    const { ctx } = ctxReturning([
      { title: 'outer', publishedAt: '2026-12-04T01:00:00.000Z', paper: { id: '2412.99999', title: 'Inner  Title', summary: 'Abstract.' } },
      { title: 'no id', paper: {} },
    ]);
    expect(await FETCHERS_BY_KIND['hf-daily-papers'](source({ kind: 'hf-daily-papers' }), ctx)).toEqual([
      { url: 'https://huggingface.co/papers/2412.99999', title: 'Inner Title', publishedAt: '2026-12-04T01:00:00.000Z', summary: 'Abstract.' },
    ]);
  });

  it('throws when the endpoint does not return a list', async () => {
    const { ctx } = ctxReturning({ error: 'x' });
    await expect(FETCHERS_BY_KIND['hf-daily-papers'](source({ kind: 'hf-daily-papers' }), ctx)).rejects.toThrow('did not return a list');
  });
});

describe('github-search fetcher', () => {
  it('builds the query from topics and a two-day created-since date, sorted by stars', () => {
    const url = new URL(githubSearchUrl('https://api.github.com/search/repositories', ['llm', 'agents'], NOW));
    expect(url.searchParams.get('q')).toBe('topic:llm OR topic:agents created:>2026-12-02');
    expect(url.searchParams.get('sort')).toBe('stars');
    expect(url.searchParams.get('order')).toBe('desc');
    expect(url.searchParams.get('per_page')).toBe('20');
  });

  it('maps repositories, with stars, language and licence in the summary', async () => {
    const { ctx, fetchFn } = ctxReturning({
      items: [
        { full_name: 'acme/agent', html_url: 'https://github.com/acme/agent', description: 'An agent runtime', created_at: '2026-12-03T08:00:00Z',
          stargazers_count: 420, language: 'Rust', license: { spdx_id: 'MIT' } },
        { full_name: 'acme/nolicense', html_url: 'https://github.com/acme/nolicense', description: null, stargazers_count: 3, license: { spdx_id: 'NOASSERTION' } },
        { full_name: 'broken' },
      ],
    });
    const rows = await FETCHERS_BY_KIND['github-search'](source({ kind: 'github-search', topics: ['llm'], url: 'https://api.github.com/search/repositories' }), ctx);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      url: 'https://github.com/acme/agent', title: 'acme/agent', publishedAt: '2026-12-03T08:00:00.000Z',
      summary: 'An agent runtime (420 stars, Rust, licence MIT)',
    });
    expect(rows[1]!.summary).toBe('(3 stars)');
    expect((fetchFn.mock.calls[0]![1]!.headers as Record<string, string>).Accept).toBe('application/vnd.github+json');
  });

  it('refuses a row without topics', async () => {
    const { ctx } = ctxReturning({ items: [] });
    await expect(FETCHERS_BY_KIND['github-search'](source({ kind: 'github-search' }), ctx)).rejects.toThrow('no topics');
  });
});

describe('openrouter-models fetcher', () => {
  const created = (hoursAgo: number) => Math.floor((NOW.getTime() - hoursAgo * 3_600_000) / 1000);

  it('keeps only models created inside the window and quotes the list pricing', async () => {
    const { ctx } = ctxReturning({
      data: [
        { id: 'acme/new-1', name: 'Acme New', created: created(10), description: 'A fast model.', context_length: 128000, pricing: { prompt: '0.000001', completion: '0.000002' } },
        { id: 'acme/old', name: 'Old', created: created(200) },
        { name: 'no id', created: created(1) },
      ],
    });
    const rows = await FETCHERS_BY_KIND['openrouter-models'](source({ kind: 'openrouter-models', windowHours: 48 }), ctx);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ url: 'https://openrouter.ai/acme/new-1', title: 'Acme New' });
    expect(rows[0]!.publishedAt).toBe(new Date(created(10) * 1000).toISOString());
    expect(rows[0]!.summary).toContain('128000 token context');
    expect(rows[0]!.summary).toContain('prompt price 0.000001 per token');
  });

  it('defaults the window to 48 hours', async () => {
    const { ctx } = ctxReturning({ data: [{ id: 'a/b', created: created(47) }, { id: 'a/c', created: created(49) }] });
    const rows = await FETCHERS_BY_KIND['openrouter-models'](source({ kind: 'openrouter-models' }), ctx);
    expect(rows.map((r) => r.url)).toEqual(['https://openrouter.ai/a/b']);
  });
});
