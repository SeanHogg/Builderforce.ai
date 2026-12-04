/**
 * Minimal RSS / Atom feed reader for the rss workflow trigger.
 *
 * The Workers runtime has no DOM/XML parser, so this does a deliberately small
 * regex extraction of the fields we need to detect "new items": a stable id
 * (RSS `<guid>`, else `<link>`, else `<title>`; Atom `<id>`, else `<link href>`),
 * a title, and a link. It is not a general-purpose XML parser — it targets the
 * common RSS 2.0 and Atom shapes feeds actually publish.
 *
 * Items are returned newest-first (document order, which both formats use).
 */

export interface FeedItem {
  /** Stable identifier used for dedup (guid / atom id / link / title). */
  id: string;
  title: string;
  link: string;
  /** Publication time as an ISO string (RSS `pubDate`, Atom `published` / `updated`, `dc:date`), or null. */
  published: string | null;
  /** Plain-text summary (tags stripped, entities decoded, whitespace collapsed), at most `SUMMARY_MAX_CHARS`. */
  summary: string;
}

/** Longest `summary` a parsed item carries. */
export const SUMMARY_MAX_CHARS = 600;

/** Strip CDATA wrappers and decode the handful of XML entities feeds use. */
function clean(raw: string | undefined): string {
  if (!raw) return '';
  let s = raw.trim();
  const cdata = s.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
  if (cdata && cdata[1] !== undefined) s = cdata[1];
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}

function tagContent(block: string, tag: string): string | undefined {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
  return m ? m[1] : undefined;
}

/** Atom links are `<link href="…"/>`; prefer rel="alternate" or the first link. */
function atomLink(block: string): string | undefined {
  const links = [...block.matchAll(/<link\b[^>]*\bhref=["']([^"']+)["'][^>]*>/gi)];
  if (links.length === 0) return undefined;
  const alt = links.find((l) => /rel=["']alternate["']/i.test(l[0]));
  return (alt ?? links[0])?.[1];
}

/** HTML (as feeds embed it in descriptions) to plain text, capped at `SUMMARY_MAX_CHARS`. */
function toPlainSummary(html: string): string {
  const text = html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > SUMMARY_MAX_CHARS ? `${text.slice(0, SUMMARY_MAX_CHARS - 1).trimEnd()}…` : text;
}

/** The first publication-time tag that parses to a real date, as ISO; null when none does. */
function publishedIso(block: string): string | null {
  for (const tag of ['pubDate', 'published', 'updated', 'dc:date']) {
    const raw = clean(tagContent(block, tag));
    if (!raw) continue;
    const time = Date.parse(raw);
    if (!Number.isNaN(time)) return new Date(time).toISOString();
  }
  return null;
}

/** The richest short description a feed item offers: Atom summary, RSS description, then full content. */
function summaryOf(block: string): string {
  for (const tag of ['summary', 'description', 'content:encoded', 'content']) {
    const text = toPlainSummary(clean(tagContent(block, tag)));
    if (text) return text;
  }
  return '';
}

/** Parse a feed body (RSS or Atom) into items, newest-first. */
export function parseFeed(xml: string): FeedItem[] {
  const items: FeedItem[] = [];
  // RSS <item> and Atom <entry> are handled the same way.
  const blocks = [...xml.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)].map((m) => m[0]);

  for (const block of blocks) {
    const title = clean(tagContent(block, 'title'));
    const guid = clean(tagContent(block, 'guid') ?? tagContent(block, 'id'));
    const link = clean(tagContent(block, 'link')) || clean(atomLink(block));
    const id = guid || link || title;
    if (!id) continue;
    items.push({ id, title, link, published: publishedIso(block), summary: summaryOf(block) });
  }
  return items;
}

/** Fetch + parse a feed URL into items (newest-first). Throws on HTTP failure. */
export async function fetchFeedItems(feedUrl: string): Promise<FeedItem[]> {
  const res = await fetch(feedUrl, {
    headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' },
  });
  if (!res.ok) throw new Error(`feed ${res.status}`);
  return parseFeed(await res.text());
}
