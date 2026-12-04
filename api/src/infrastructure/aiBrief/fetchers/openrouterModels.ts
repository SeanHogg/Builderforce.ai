/**
 * `openrouter-models` fetcher: models in OpenRouter's public list created within the row's `windowHours`
 * (default 48). `created` is unix seconds. Price per token is quoted from the list, never computed.
 */
import type { SourceFetcher } from '../../../application/aiBrief/briefPorts';
import { fetchBriefJson } from './briefHttp';
import { clipSummary, oneLine } from './briefText';

export const DEFAULT_WINDOW_HOURS = 48;

interface OpenRouterModel {
  id?: string;
  name?: string;
  created?: number;
  description?: string;
  context_length?: number;
  pricing?: { prompt?: string; completion?: string };
}

export const fetchOpenrouterModels: SourceFetcher = async (source, ctx) => {
  const body = await fetchBriefJson<{ data?: OpenRouterModel[] }>(ctx, source.url);
  const since = ctx.now.getTime() - (source.windowHours ?? DEFAULT_WINDOW_HOURS) * 3_600_000;
  return (body.data ?? []).flatMap((model) => {
    if (!model.id || typeof model.created !== 'number') return [];
    const createdMs = model.created * 1_000;
    if (createdMs < since) return [];
    const facts = [
      model.context_length ? `${model.context_length} token context` : null,
      model.pricing?.prompt ? `prompt price ${model.pricing.prompt} per token` : null,
      model.pricing?.completion ? `completion price ${model.pricing.completion} per token` : null,
    ].filter(Boolean).join(', ');
    return [{
      url: `https://openrouter.ai/${model.id}`,
      title: oneLine(model.name) || model.id,
      publishedAt: new Date(createdMs).toISOString(),
      summary: clipSummary(`${oneLine(model.description)} ${facts ? `(${facts})` : ''}`),
    }];
  });
};
