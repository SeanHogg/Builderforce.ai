/** `hf-daily-papers` fetcher: Hugging Face's community-upvoted paper list (JSON). */
import type { SourceFetcher } from '../../../application/aiBrief/briefPorts';
import { fetchBriefJson } from './briefHttp';
import { clipSummary, isoOrNull, oneLine } from './briefText';

interface DailyPaper {
  title?: string;
  summary?: string;
  publishedAt?: string;
  paper?: { id?: string; title?: string; summary?: string; publishedAt?: string };
}

export const fetchHfDailyPapers: SourceFetcher = async (source, ctx) => {
  const rows = await fetchBriefJson<DailyPaper[]>(ctx, source.url);
  if (!Array.isArray(rows)) throw new Error('daily_papers did not return a list');
  return rows.flatMap((row) => {
    const id = row.paper?.id;
    const title = oneLine(row.paper?.title ?? row.title);
    if (!id || !title) return [];
    return [{
      url: `https://huggingface.co/papers/${id}`,
      title,
      publishedAt: isoOrNull(row.publishedAt ?? row.paper?.publishedAt),
      summary: clipSummary(row.paper?.summary ?? row.summary),
    }];
  });
};
