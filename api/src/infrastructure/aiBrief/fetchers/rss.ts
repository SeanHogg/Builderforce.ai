/**
 * `rss` fetcher: any RSS 2.0 or Atom feed. Parsing is the shared `parseFeed` (it returns `published` and
 * `summary` too) - there is no second feed parser.
 */
import type { SourceFetcher } from '../../../application/aiBrief/briefPorts';
import { parseFeed } from '../../../application/workflow/rssFeed';
import { fetchBriefText } from './briefHttp';
import { oneLine } from './briefText';

export const fetchRss: SourceFetcher = async (source, ctx) => {
  const items = parseFeed(await fetchBriefText(ctx, source.url));
  return items
    .filter((item) => item.link)
    .map((item) => ({
      url: item.link,
      title: oneLine(item.title),
      publishedAt: item.published,
      summary: item.summary,
    }));
};
