/**
 * ONE fetch pipeline: the Brain `web.fetch` tool (`fetchWebDocument`) and the cloud agent
 * `web_fetch` tool (`cloudWeb.fetchCached`) share one egress guard, one HTML → text
 * reduction and one capped body reader. These tests pin that they cannot drift apart again.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../infrastructure/net/fetchPublic', () => ({ fetchPublic: vi.fn() }));

import { fetchPublic } from '../../infrastructure/net/fetchPublic';
import type { Env } from '../../env';
import { fetchCached } from '../runtime/cloudWeb';
import { classifyWebEgress } from '../runtime/cloudWebEgress';
import { assertSafeUrl } from '../../infrastructure/net/ssrfGuard';
import { fetchWebDocument, htmlToText, readCapped } from './webFetch';

const env = {} as Env;

const HOSTILE = [
  'http://localhost/x',
  'http://localhost./x',
  'http://127.0.0.1/x',
  'http://169.254.169.254/latest/meta-data',
  'http://metadata.google.internal/x',
  'http://10.0.0.5/x',
  'https://192.168.1.1/x',
  'http://172.16.0.1/x',
  'http://100.64.0.1/x',
  'http://internal.service.local/x',
  'http://db.internal/x',
  'http://[::1]/x',
  'http://[fd00::1]/x',
  'http://[fe80::1]/x',
  'http://[::ffff:169.254.169.254]/x',
];

beforeEach(() => {
  vi.mocked(fetchPublic).mockReset();
});

describe('one egress guard for both fetch entry points', () => {
  it('regression: both entry points reject the same private/loopback/metadata addresses, without fetching', async () => {
    for (const url of HOSTILE) {
      expect(classifyWebEgress(url), `classifyWebEgress ${url}`).toBeTruthy();
      expect(() => assertSafeUrl(url, { allowHttp: true }), `assertSafeUrl ${url}`).toThrow();
      await expect(fetchWebDocument(url), `fetchWebDocument ${url}`).rejects.toThrow();
      const cloud = await fetchCached(env, url);
      expect(cloud.ok, `fetchCached ${url}`).toBe(false);
    }
    expect(fetchPublic).not.toHaveBeenCalled();
  });

  it('regression: both entry points allow the same public hosts', () => {
    for (const url of ['https://example.com/docs', 'http://fcc.gov/', 'https://fdic.gov/']) {
      expect(classifyWebEgress(url), url).toBeNull();
      expect(() => assertSafeUrl(url, { allowHttp: true }), url).not.toThrow();
    }
  });

  it('regression: the cloud tool refuses a redirect to the metadata endpoint BEFORE contacting it', async () => {
    vi.mocked(fetchPublic).mockResolvedValueOnce(
      new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data' } }),
    );
    const result = await fetchCached(env, 'https://redirector.example.com/open');
    expect(result.ok).toBe(false);
    expect(fetchPublic).toHaveBeenCalledTimes(1);
  });
});

describe('one HTML → text reduction for both entry points', () => {
  const HTML = [
    '<html><head><title>T &amp; U</title><style>.a{}</style></head><body>',
    '<!-- c --><h1>Heading</h1><p>One &amp;lt; two\n  wrapped &#x41;&#66; &nbsp;done</p>',
    '<ul><li>a</li><li>b</li></ul><script>evil()</script><p>a&#99999999;b</p></body></html>',
  ].join('');

  it('regression: fetchWebDocument and fetchCached produce identical text for the same HTML', async () => {
    const serve = () =>
      vi.mocked(fetchPublic).mockResolvedValueOnce(new Response(HTML, { status: 200, headers: { 'content-type': 'text/html' } }));
    serve();
    const brain = await fetchWebDocument('https://unified-a.example.com/page');
    serve();
    const cloud = await fetchCached(env, 'https://unified-b.example.com/page');
    expect(cloud.ok).toBe(true);
    expect(cloud.content).toBe(brain.text);
    expect(brain.text).toBe(htmlToText(HTML));
    expect(brain.text).not.toMatch(/evil|Heading\s*Heading/);
  });

  it('regression: the cloud surface re-exports the SAME htmlToText', async () => {
    const cloudWeb = await import('../runtime/cloudWeb');
    expect(cloudWeb.htmlToText).toBe(htmlToText);
  });
});

describe('readCapped', () => {
  it('cuts the body at the cap and reports truncation', async () => {
    const out = await readCapped(new Response('abcdefghij'), 4);
    expect(out).toEqual({ text: 'abcd', truncated: true });
  });

  it('returns a short body whole and untruncated', async () => {
    const out = await readCapped(new Response('abc'), 100);
    expect(out).toEqual({ text: 'abc', truncated: false });
  });
});
