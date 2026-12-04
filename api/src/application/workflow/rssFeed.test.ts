import { describe, it, expect } from 'vitest';
import { parseFeed } from './rssFeed';

describe('parseFeed (RSS 2.0)', () => {
  const rss = `<?xml version="1.0"?>
    <rss version="2.0"><channel>
      <title>Example</title>
      <item>
        <title>First post</title>
        <link>https://ex.com/1</link>
        <guid>guid-1</guid>
      </item>
      <item>
        <title><![CDATA[Second & special]]></title>
        <link>https://ex.com/2</link>
        <guid>guid-2</guid>
      </item>
    </channel></rss>`;

  it('extracts items newest-first with guid as id', () => {
    const items = parseFeed(rss);
    expect(items).toHaveLength(2);
    expect(items[0]?.id).toBe('guid-1');
    expect(items[0]?.title).toBe('First post');
    expect(items[0]?.link).toBe('https://ex.com/1');
  });

  it('unwraps CDATA and decodes entities in titles', () => {
    const items = parseFeed(rss);
    expect(items[1]?.title).toBe('Second & special');
  });
});

describe('parseFeed (Atom)', () => {
  const atom = `<?xml version="1.0"?>
    <feed xmlns="http://www.w3.org/2005/Atom">
      <entry>
        <title>Atom one</title>
        <id>atom-id-1</id>
        <link rel="alternate" href="https://ex.com/a1"/>
      </entry>
    </feed>`;

  it('uses <id> and the alternate link href', () => {
    const items = parseFeed(atom);
    expect(items).toHaveLength(1);
    expect(items[0]?.id).toBe('atom-id-1');
    expect(items[0]?.link).toBe('https://ex.com/a1');
  });
});

describe('parseFeed (published + summary)', () => {
  it('reads an RSS pubDate as ISO and a description as plain text', () => {
    const [item] = parseFeed(`<rss><channel><item>
      <title>T</title><link>https://ex.com/t</link>
      <pubDate>Thu, 04 Dec 2026 08:30:00 GMT</pubDate>
      <description><![CDATA[<p>Hello <b>world</b> &amp; more</p><script>x()</script>]]></description>
    </item></channel></rss>`);
    expect(item?.published).toBe('2026-12-04T08:30:00.000Z');
    expect(item?.summary).toBe('Hello world & more');
  });

  it('reads Atom published (falling back to updated) and summary, decoding escaped HTML', () => {
    const items = parseFeed(`<feed>
      <entry><title>A</title><id>a</id><link href="https://ex.com/a"/>
        <published>2026-12-03T10:00:00Z</published><updated>2026-12-04T00:00:00Z</updated>
        <summary>&lt;p&gt;Abstract &lt;i&gt;text&lt;/i&gt;&lt;/p&gt;</summary></entry>
      <entry><title>B</title><id>b</id><link href="https://ex.com/b"/>
        <updated>2026-12-02T00:00:00Z</updated></entry>
    </feed>`);
    expect(items[0]?.published).toBe('2026-12-03T10:00:00.000Z');
    expect(items[0]?.summary).toBe('Abstract text');
    expect(items[1]?.published).toBe('2026-12-02T00:00:00.000Z');
    expect(items[1]?.summary).toBe('');
  });

  it('is null for an unparseable date and caps the summary at 600 chars', () => {
    const [item] = parseFeed(`<rss><item><title>T</title><link>https://ex.com/t</link>
      <pubDate>not a date</pubDate><description>${'word '.repeat(300)}</description></item></rss>`);
    expect(item?.published).toBeNull();
    expect(item?.summary.length).toBeLessThanOrEqual(600);
    expect(item?.summary.endsWith('…')).toBe(true);
  });

  it('regression: id, title and link are unchanged for existing callers, and missing extras are empty', () => {
    const [item] = parseFeed('<rss><item><title>Plain</title><link>https://ex.com/p</link><guid>g1</guid></item></rss>');
    expect(item).toEqual({ id: 'g1', title: 'Plain', link: 'https://ex.com/p', published: null, summary: '' });
  });
});

describe('parseFeed (degenerate)', () => {
  it('falls back to link, then title, for the id', () => {
    const items = parseFeed('<rss><item><title>No guid</title><link>https://ex.com/x</link></item></rss>');
    expect(items[0]?.id).toBe('https://ex.com/x');
  });
  it('returns empty for non-feed input', () => {
    expect(parseFeed('<html><body>not a feed</body></html>')).toEqual([]);
  });
});
