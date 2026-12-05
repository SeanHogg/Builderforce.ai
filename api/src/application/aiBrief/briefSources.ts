/**
 * The Daily AI Brief source registry - DATA, not code.
 *
 * A new source is a row here. A new KIND is a new fetcher in
 * `infrastructure/aiBrief/fetchers/<kind>.ts` registered in `FETCHERS_BY_KIND`, and one entry in
 * `BRIEF_SOURCE_KINDS` below: nothing branches on a source key anywhere else.
 *
 * The source LABEL shown to readers comes from here (it is never stored on an item), so renaming a
 * source needs no backfill. Sources with no machine-readable feed (Artificial Analysis, LM Arena,
 * SWE-bench, Anthropic Engineering) are deliberately absent; see the Gap Register entry.
 */
import type { SourceGroup } from '@builderforce/ai-brief-contract';

export const BRIEF_SOURCE_KINDS = ['rss', 'arxiv', 'hf-daily-papers', 'github-search', 'openrouter-models'] as const;
export type BriefSourceKind = (typeof BRIEF_SOURCE_KINDS)[number];

export interface BriefSource {
  /** Stable slug stored on every item (`ai_brief_items.source_key`). Never reuse one. */
  key: string;
  label: string;
  group: SourceGroup;
  kind: BriefSourceKind;
  /** The feed / API endpoint the fetcher reads. */
  url: string;
  /** Where a human reads the source. */
  homepage: string;
  /** `github-search` only: topics OR-ed into the search query. */
  topics?: readonly string[];
  /** `openrouter-models` only: a model counts as new when created within this many hours. */
  windowHours?: number;
}

const arxiv = (category: string, label: string): BriefSource => ({
  key: `arxiv-${category.replace('.', '-').toLowerCase()}`,
  label,
  group: 'research',
  kind: 'arxiv',
  url: `https://export.arxiv.org/api/query?search_query=cat:${category}&sortBy=submittedDate&sortOrder=descending&max_results=30`,
  homepage: `https://arxiv.org/list/${category}/recent`,
});

export const BRIEF_SOURCES: readonly BriefSource[] = [
  arxiv('cs.AI', 'arXiv cs.AI'),
  arxiv('cs.LG', 'arXiv cs.LG'),
  arxiv('cs.CL', 'arXiv cs.CL'),
  {
    key: 'hf-daily-papers',
    label: 'Hugging Face Daily Papers',
    group: 'research',
    kind: 'hf-daily-papers',
    url: 'https://huggingface.co/api/daily_papers',
    homepage: 'https://huggingface.co/papers',
  },
  {
    key: 'hf-blog',
    label: 'Hugging Face Blog',
    group: 'models-benchmarks',
    kind: 'rss',
    url: 'https://huggingface.co/blog/feed.xml',
    homepage: 'https://huggingface.co/blog',
  },
  {
    // The registry url is the endpoint; the fetcher builds `q` from `topics` and a created-since date.
    key: 'github-new-ai-repos',
    label: 'GitHub (new AI repos)',
    group: 'agentic',
    kind: 'github-search',
    url: 'https://api.github.com/search/repositories',
    homepage: 'https://github.com/topics/llm',
    topics: ['llm', 'agents', 'ai-agents', 'llm-inference', 'local-llm', 'rag'],
  },
  {
    key: 'openrouter-models',
    label: 'OpenRouter (new models)',
    group: 'models-benchmarks',
    kind: 'openrouter-models',
    url: 'https://openrouter.ai/api/v1/models',
    homepage: 'https://openrouter.ai/models?order=newest',
    windowHours: 48,
  },
  {
    key: 'latent-space',
    label: 'Latent Space',
    group: 'frontier',
    kind: 'rss',
    url: 'https://www.latent.space/feed',
    homepage: 'https://www.latent.space',
  },
  {
    key: 'simon-willison',
    label: 'Simon Willison',
    group: 'frontier',
    kind: 'rss',
    url: 'https://simonwillison.net/atom/everything/',
    homepage: 'https://simonwillison.net',
  },
  {
    key: 'interconnects',
    label: 'Interconnects',
    group: 'frontier',
    kind: 'rss',
    url: 'https://www.interconnects.ai/feed',
    homepage: 'https://www.interconnects.ai',
  },
  {
    key: 'langchain-blog',
    label: 'LangChain Blog',
    group: 'agentic',
    kind: 'rss',
    url: 'https://www.langchain.com/blog/rss.xml',
    homepage: 'https://blog.langchain.dev',
  },
  {
    key: 'google-research',
    label: 'Google Research',
    group: 'research',
    kind: 'rss',
    url: 'https://research.google/blog/rss/',
    homepage: 'https://research.google/blog/',
  },
  {
    key: 'microsoft-research',
    label: 'Microsoft Research',
    group: 'research',
    kind: 'rss',
    url: 'https://www.microsoft.com/en-us/research/feed/',
    homepage: 'https://www.microsoft.com/en-us/research/',
  },
  {
    key: 'google-deepmind',
    label: 'Google DeepMind',
    group: 'frontier',
    kind: 'rss',
    url: 'https://deepmind.google/blog/rss.xml',
    homepage: 'https://deepmind.google/blog/',
  },
  {
    key: 'openai-news',
    label: 'OpenAI News',
    group: 'frontier',
    kind: 'rss',
    url: 'https://openai.com/news/rss.xml',
    homepage: 'https://openai.com/news/',
  },
  {
    key: 'epoch-ai',
    label: 'Epoch AI',
    group: 'models-benchmarks',
    kind: 'rss',
    url: 'https://epochai.substack.com/feed',
    homepage: 'https://epoch.ai/blog',
  },
  {
    key: 'metr',
    label: 'METR',
    group: 'models-benchmarks',
    kind: 'rss',
    url: 'https://metr.org/feed.xml',
    homepage: 'https://metr.org',
  },
];

const BY_KEY: ReadonlyMap<string, BriefSource> = new Map(BRIEF_SOURCES.map((source) => [source.key, source]));

export function briefSourceByKey(key: string): BriefSource | undefined {
  return BY_KEY.get(key);
}

/** Label + group for a stored item. A retired source key still reads (its raw key, `frontier`) rather than breaking the page. */
export function describeBriefSource(key: string): { label: string; group: SourceGroup } {
  const source = BY_KEY.get(key);
  return source ? { label: source.label, group: source.group } : { label: key, group: 'frontier' };
}
