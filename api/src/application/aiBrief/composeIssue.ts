/**
 * Step 4 of the Daily AI Brief: compose the issue from the selected items.
 *
 * Fewer than `MIN_ISSUE_ITEMS` qualifying items means NO issue that day - reported in the sweep summary,
 * not an error. Otherwise ONE `completeJson` call writes the headline, a summary (<= 3 sentences) and up
 * to three recommendations (experiments, architecture improvements or roadmap opportunities for
 * BuilderForce), each naming the items it is based on.
 *
 * The model sees items under short keys (`i1`, `i2`, ...) and cites those; a key that is not one of the
 * selected items is discarded, and a recommendation left citing nothing is discarded with it. A
 * recommendation that cites nothing real is an unsupported claim, so it never reaches the page.
 */
import { asJsonObject } from '../../domain/shared/json';
import { completeJson, jsonSchemaFormat, type JsonDispatch } from '../llm/completeJson';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import type { IssueRecommendationRecord, StoredItem } from './briefPorts';
import { describeBriefSource } from './briefSources';
import { MIN_ISSUE_ITEMS } from './rankItems';
import { trimmedText } from './trimmedText';

const SOURCE = 'application/aiBrief/composeIssue.ts';
export const MAX_RECOMMENDATIONS = 3;

export interface ComposedIssue {
  headline: string;
  summary: string;
  recommendations: IssueRecommendationRecord[];
}

export type ComposeResult =
  | { ok: true; issue: ComposedIssue }
  | { ok: false; reason: 'too-few-items' | 'llm-failed' };

const COMPOSE_SCHEMA = jsonSchemaFormat('ai_brief_issue', {
  type: 'object',
  additionalProperties: false,
  required: ['headline', 'summary', 'recommendations'],
  properties: {
    headline: { type: 'string' },
    summary: { type: 'string' },
    recommendations: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'rationale', 'itemKeys'],
        properties: {
          title: { type: 'string' },
          rationale: { type: 'string' },
          itemKeys: { type: 'array', items: { type: 'string' } },
        },
      },
    },
  },
});

const SYSTEM_PROMPT = [
  "You write today's Daily AI Brief for BuilderForce, a platform for autonomous agent execution, in-browser",
  'runtimes (WebContainers), local LLM inference, model training and cutting AI spend.',
  'Given the day\'s assessed items (each has a key like i1), return JSON:',
  '- headline: one specific line (max 100 characters) naming the most important development. No hype.',
  '- summary: at most 3 sentences on what happened today and why it matters.',
  `- recommendations: exactly ${MAX_RECOMMENDATIONS}, each an experiment, an architecture improvement or a roadmap opportunity for BuilderForce, with a title, a rationale grounded in the items, and itemKeys listing the item keys it is based on.`,
  'Use only facts present in the items. Do not invent results, repositories or numbers.',
].join('\n');

function promptFor(items: readonly StoredItem[]): string {
  return JSON.stringify(
    items.map((item, index) => ({
      key: `i${index + 1}`,
      source: describeBriefSource(item.sourceKey).label,
      category: item.category,
      title: item.title,
      summary: item.summary,
      whyItMatters: item.whyItMatters,
      evidence: item.evidence,
      maturity: item.maturity,
      benchmark: item.benchmark,
    })),
  );
}

/** The model's reply as a composed issue, citing only real items; null when it is unusable. */
export function parseComposition(value: unknown, items: readonly StoredItem[]): ComposedIssue | null {
  const body = asJsonObject(value);
  if (!body || !Array.isArray(body.recommendations)) return null;
  const headline = trimmedText(body.headline, 140);
  const summary = trimmedText(body.summary, 700);
  if (!headline || !summary) return null;

  const idByKey = new Map(items.map((item, index) => [`i${index + 1}`, item.id]));
  const recommendations: IssueRecommendationRecord[] = [];
  for (const entry of body.recommendations) {
    if (recommendations.length >= MAX_RECOMMENDATIONS) break;
    const raw = asJsonObject(entry);
    if (!raw) continue;
    const title = trimmedText(raw.title, 160);
    const rationale = trimmedText(raw.rationale, 600);
    const keys = Array.isArray(raw.itemKeys) ? raw.itemKeys : [];
    const itemIds = [...new Set(keys.map((key) => idByKey.get(String(key))).filter((id): id is string => Boolean(id)))];
    if (!title || !rationale || itemIds.length === 0) continue;
    recommendations.push({ rank: recommendations.length + 1, title, rationale, itemIds });
  }
  return recommendations.length > 0 ? { headline, summary, recommendations } : null;
}

export async function composeIssue(dispatch: JsonDispatch, items: readonly StoredItem[]): Promise<ComposeResult> {
  if (items.length < MIN_ISSUE_ITEMS) return { ok: false, reason: 'too-few-items' };

  const answer = await completeJson<ComposedIssue>(
    dispatch,
    {
      system: SYSTEM_PROMPT,
      user: promptFor(items),
      schema: COMPOSE_SCHEMA,
      temperature: 0.3,
      maxTokens: 2_000,
      useCase: 'ai-brief-compose',
    },
    (value) => parseComposition(value, items),
  );
  if (!answer.ok) {
    reportCaughtError(new Error(`ai-brief composition failed: ${answer.reason} - ${answer.detail}`), {
      source: SOURCE,
      operation: 'composeIssue',
      level: 'warning',
      context: { reason: answer.reason, status: answer.status, items: items.length },
    });
    return { ok: false, reason: 'llm-failed' };
  }
  return { ok: true, issue: answer.value };
}
