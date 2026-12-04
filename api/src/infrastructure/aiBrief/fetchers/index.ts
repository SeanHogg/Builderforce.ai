/**
 * The fetcher for each source KIND. Typed over `BriefSourceKind`, so adding a kind to the registry without
 * a fetcher here is a compile error; nothing anywhere else branches on a kind.
 */
import type { FetchersByKind } from '../../../application/aiBrief/briefPorts';
import { fetchArxiv } from './arxiv';
import { fetchGithubSearch } from './githubSearch';
import { fetchHfDailyPapers } from './hfDailyPapers';
import { fetchOpenrouterModels } from './openrouterModels';
import { fetchRss } from './rss';

export const FETCHERS_BY_KIND: FetchersByKind = {
  rss: fetchRss,
  arxiv: fetchArxiv,
  'hf-daily-papers': fetchHfDailyPapers,
  'github-search': fetchGithubSearch,
  'openrouter-models': fetchOpenrouterModels,
};
