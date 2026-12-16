/**
 * The Brain's server-side web fetch decodes entities with THE shared decoder
 * (`@builderforce/agent-tools` `decodeEntities`), not a copy of its own. The old
 * copy decoded `&amp;` FIRST, so a double-escaped page (`&amp;lt;` — a page that
 * SHOWS the text `&lt;`) reached the model as `<`, and a numeric reference outside
 * Unicode threw out of `String.fromCodePoint`, failing the whole fetch.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../infrastructure/net/ssrfGuard', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/net/ssrfGuard')>()),
  assertSafeUrl: vi.fn(),
}));
vi.mock('../../infrastructure/net/fetchPublic', () => ({ fetchPublic: vi.fn() }));

import { fetchPublic } from '../../infrastructure/net/fetchPublic';
import { fetchWebDocument } from './webFetch';

function servesHtml(html: string): void {
  vi.mocked(fetchPublic).mockResolvedValue(new Response(html, { status: 200, headers: { 'content-type': 'text/html' } }));
}

beforeEach(() => {
  vi.mocked(fetchPublic).mockReset();
});

describe('fetchWebDocument entity decoding', () => {
  it('regression: a double-escaped entity reaches the model as the text it shows, never re-decoded', async () => {
    servesHtml('<html><head><title>A &amp;lt; B</title></head><body><p>Write &amp;lt;div&amp;gt; to open a div.</p></body></html>');
    const doc = await fetchWebDocument('https://example.com/page');
    expect(doc.title).toBe('A &lt; B');
    expect(doc.text).toBe('Write &lt;div&gt; to open a div.');
  });

  it('regression: hex references and upper-case named entities decode', async () => {
    servesHtml('<html><body><p>&#x41;&#66; &LT;tag&GT; &AMP;</p></body></html>');
    const doc = await fetchWebDocument('https://example.com/page');
    expect(doc.text).toBe('AB <tag> &');
  });

  it('regression: a numeric reference outside Unicode is U+FFFD, not a failed fetch', async () => {
    servesHtml('<html><body><p>a&#99999999;b</p></body></html>');
    const doc = await fetchWebDocument('https://example.com/page');
    expect(doc.text).toBe('a�b');
  });

  it('still decodes the common entities as before', async () => {
    servesHtml('<html><body><p>a &amp; b &lt;c&gt; &quot;d&quot; &#39;e&#39;&nbsp;f</p></body></html>');
    const doc = await fetchWebDocument('https://example.com/page');
    expect(doc.text).toBe('a & b <c> "d" \'e\' f');
  });
});
