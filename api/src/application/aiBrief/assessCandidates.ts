/**
 * Step 3 of the Daily AI Brief: the LLM assesses each new candidate.
 *
 * Candidates go to the operator pool (`{ kind: 'ide' }`) in batches of `ASSESS_BATCH_SIZE` through
 * `completeJson` with a strict JSON schema. Nothing the model says is trusted unchecked:
 *
 *   - an item whose category / evidence / maturity is not in the contract's vocabulary, whose scores are
 *     not integers 0-5, or whose summary or "why it matters" is empty or null is DROPPED and counted;
 *   - the model may not invent a repository: a `repoUrl` that does not appear in the candidate's own text
 *     (url, title, description) is replaced by null. Licence and benchmark are free text and may be null.
 *
 * A failed or unusable batch is REPORTED (logged with its source keys, counted in `failedBatches`) and
 * its candidates are simply not stored, so they are retried tomorrow. Nothing here throws.
 */
import {
  EVIDENCE_LEVELS,
  MATURITY_LEVELS,
  RADAR_CATEGORIES,
  isRadarCategory,
  type EvidenceLevel,
  type MaturityLevel,
} from '@builderforce/ai-brief-contract';
import { asJsonObject } from '../../domain/shared/json';
import { completeJson, jsonSchemaFormat, type JsonDispatch } from '../llm/completeJson';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import type { AssessedItem, Candidate } from './briefPorts';
import { describeBriefSource } from './briefSources';
import { scoreItem } from './rankItems';
import { trimmedText } from './trimmedText';

export const ASSESS_BATCH_SIZE = 10;
const SOURCE = 'application/aiBrief/assessCandidates.ts';
const MAX_TEXT_CHARS = 600;

export interface AssessResult {
  assessed: AssessedItem[];
  /** Batches the model failed or answered unusably - their candidates are retried tomorrow. */
  failedBatches: number;
  /** Items inside an otherwise good batch that failed validation, or that the model skipped. */
  droppedItems: number;
}

const ITEM_PROPERTIES = {
  index: { type: 'integer' },
  category: { type: 'string', enum: [...RADAR_CATEGORIES] },
  summary: { type: 'string' },
  whyItMatters: { type: 'string' },
  evidence: { type: 'string', enum: [...EVIDENCE_LEVELS] },
  maturity: { type: 'string', enum: [...MATURITY_LEVELS] },
  novelty: { type: 'integer', minimum: 0, maximum: 5 },
  relevance: { type: 'integer', minimum: 0, maximum: 5 },
  repoUrl: { type: ['string', 'null'] },
  license: { type: ['string', 'null'] },
  benchmark: { type: ['string', 'null'] },
} as const;

const ASSESS_SCHEMA = jsonSchemaFormat('ai_brief_assessment', {
  type: 'object',
  additionalProperties: false,
  required: ['items'],
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: Object.keys(ITEM_PROPERTIES),
        properties: ITEM_PROPERTIES,
      },
    },
  },
});

const SYSTEM_PROMPT = [
  'You assess new AI discoveries for BuilderForce, a platform for autonomous agent execution, in-browser',
  'runtimes (WebContainers), local LLM inference, model training and cutting AI spend.',
  'For EACH input item return one object with the same `index`:',
  `- category: one of ${RADAR_CATEGORIES.join(', ')}.`,
  '- summary: at most 2 sentences saying what it is, in your own words.',
  '- whyItMatters: its potential application to BuilderForce (autonomous execution, WebContainers / browser runtimes, local LLM inference, model training, cutting AI spend). Be concrete and honest; if it barely applies, say so.',
  '- evidence: "verified" only when the text shows reproducible results or benchmarks; "claim" for untested research claims; otherwise "unknown".',
  `- maturity: one of ${MATURITY_LEVELS.join(', ')}.`,
  '- novelty and relevance: integers 0-5 (relevance to BuilderForce).',
  '- repoUrl, license, benchmark: ONLY if the item text states them, copied from it (benchmark is a short quoted result). NEVER invent a repository, a licence or a benchmark: when it is absent, use null.',
  'Reply with JSON only: {"items": [...]}.',
].join('\n');

const text = (value: unknown, max = MAX_TEXT_CHARS): string | null => trimmedText(value, max);

function score05(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 5 ? value : null;
}

const normalise = (value: string) => value.trim().toLowerCase().replace(/\/+$/, '');

/** A repository URL is kept only when the candidate's own text contains it - otherwise the model made it up. */
function groundedRepoUrl(value: unknown, candidate: Candidate): string | null {
  const url = text(value, 300);
  if (!url || !/^https?:\/\//i.test(url)) return null;
  const haystack = `${candidate.url}\n${candidate.title}\n${candidate.summary}`.toLowerCase();
  return haystack.includes(normalise(url)) ? url : null;
}

/** One model answer to a validated item, or null when it cannot be stored. */
export function parseAssessment(raw: unknown, candidate: Candidate): AssessedItem | null {
  const answer = asJsonObject(raw);
  if (!answer) return null;
  const category = typeof answer.category === 'string' && isRadarCategory(answer.category) ? answer.category : null;
  const evidence = (EVIDENCE_LEVELS as readonly unknown[]).includes(answer.evidence) ? (answer.evidence as EvidenceLevel) : null;
  const maturity = (MATURITY_LEVELS as readonly unknown[]).includes(answer.maturity) ? (answer.maturity as MaturityLevel) : null;
  const summary = text(answer.summary);
  const whyItMatters = text(answer.whyItMatters);
  const novelty = score05(answer.novelty);
  const relevance = score05(answer.relevance);
  if (!category || !evidence || !maturity || !summary || !whyItMatters || novelty === null || relevance === null) return null;

  return {
    sourceKey: candidate.sourceKey,
    fingerprint: candidate.fingerprint,
    url: candidate.url,
    title: candidate.title,
    publishedAt: candidate.publishedAt,
    category,
    summary,
    whyItMatters,
    evidence,
    maturity,
    novelty,
    relevance,
    repoUrl: groundedRepoUrl(answer.repoUrl, candidate),
    license: text(answer.license, 120),
    benchmark: text(answer.benchmark, 300),
    score: scoreItem({ relevance, novelty, maturity, evidence }),
  };
}

function promptFor(batch: Candidate[]): string {
  return JSON.stringify(
    batch.map((candidate, index) => ({
      index,
      source: describeBriefSource(candidate.sourceKey).label,
      title: candidate.title,
      url: candidate.url,
      publishedAt: candidate.publishedAt,
      text: candidate.summary,
    })),
  );
}

interface BatchOutcome {
  assessed: AssessedItem[];
  dropped: number;
  failed: boolean;
}

async function assessBatch(dispatch: JsonDispatch, batch: Candidate[]): Promise<BatchOutcome> {
  const answer = await completeJson<unknown[]>(
    dispatch,
    {
      system: SYSTEM_PROMPT,
      user: promptFor(batch),
      schema: ASSESS_SCHEMA,
      maxTokens: 4_000,
      useCase: 'ai-brief-assess',
    },
    (value) => {
      const body = asJsonObject(value);
      return body && Array.isArray(body.items) ? body.items : null;
    },
  );

  if (!answer.ok) {
    reportCaughtError(new Error(`ai-brief assessment batch failed: ${answer.reason} - ${answer.detail}`), {
      source: SOURCE,
      operation: 'assessBatch',
      level: 'warning',
      context: { reason: answer.reason, status: answer.status, sourceKeys: [...new Set(batch.map((c) => c.sourceKey))] },
    });
    return { assessed: [], dropped: 0, failed: true };
  }

  const assessed: AssessedItem[] = [];
  const claimed = new Set<number>();
  for (const raw of answer.value) {
    const rawIndex = asJsonObject(raw)?.index;
    const index = typeof rawIndex === 'number' ? rawIndex : -1;
    const candidate = batch[index];
    if (!candidate || claimed.has(index)) continue;
    claimed.add(index);
    const item = parseAssessment(raw, candidate);
    if (item) assessed.push(item);
  }
  // Dropped = everything in the batch the model skipped or got wrong; it comes back tomorrow.
  return { assessed, dropped: batch.length - assessed.length, failed: false };
}

export async function assessCandidates(dispatch: JsonDispatch, candidates: readonly Candidate[]): Promise<AssessResult> {
  const batches: Candidate[][] = [];
  for (let i = 0; i < candidates.length; i += ASSESS_BATCH_SIZE) batches.push(candidates.slice(i, i + ASSESS_BATCH_SIZE));

  const outcomes = await Promise.all(batches.map((batch) => assessBatch(dispatch, batch)));
  return {
    assessed: outcomes.flatMap((outcome) => outcome.assessed),
    failedBatches: outcomes.filter((outcome) => outcome.failed).length,
    droppedItems: outcomes.reduce((total, outcome) => total + outcome.dropped, 0),
  };
}
