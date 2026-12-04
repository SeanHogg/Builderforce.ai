/**
 * `arxiv` fetcher: the arXiv Atom API. Same parser as every feed (`parseFeed`), plus the one thing that is
 * arXiv's own: a paper is identified by its abstract page WITHOUT the version suffix, over https, so v1 and
 * v2 of one paper (and the http/https spellings of its link) are one item and dedupe by fingerprint.
 */
import type { SourceFetcher } from '../../../application/aiBrief/briefPorts';
import { parseFeed } from '../../../application/workflow/rssFeed';
import { fetchBriefText } from './briefHttp';
import { clipSummary, oneLine } from './briefText';

/** `http://arxiv.org/abs/2412.01234v2` -> `https://arxiv.org/abs/2412.01234`; anything else unchanged. */
export function canonicalArxivUrl(link: string): string {
  return link.replace(/^http:\/\//i, 'https://').replace(/(\/abs\/[^?#]+?)v\d+(?=$|[?#])/i, '$1');
}

export const fetchArxiv: SourceFetcher = async (source, ctx) => {
  const items = parseFeed(await fetchBriefText(ctx, source.url));
  return items
    .filter((item) => item.link)
    .map((item) => ({
      url: canonicalArxivUrl(item.link),
      title: oneLine(item.title),
      publishedAt: item.published,
      summary: clipSummary(item.summary),
    }));
};
