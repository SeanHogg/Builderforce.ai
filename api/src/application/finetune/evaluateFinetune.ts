/**
 * The OPTIONAL model judge for a held-out eval (docs/specs/own-model.md §4, Eval).
 *
 * `evaluateArtifact` scores deterministically first (exact match, ROUGE-L, perplexity); when
 * the caller asks for a judge and a gateway key is configured, this asks the gateway to score
 * the artifact's actual outputs against the dataset's expected outputs and records its verdict
 * as the `judge` metric. When the judge is unreachable or its reply unreadable the verdict is
 * `null` — there is no neutral fallback score (the old 0.5 is gone).
 */
import { completeJson, type JsonProxy } from '../llm/completeJson';
import { clamp } from '../../domain/shared/numbers';
import type { EvalJudge, JudgedRow } from '../modelArtifacts/evaluateArtifact';

/** Structured judge verdict. Rates 0..1 except `hallucination_rate` (0 = none). */
export interface FinetuneEvalResult {
  score: number;
  code_correctness: number | null;
  reasoning_quality: number | null;
  hallucination_rate: number | null;
  details: string;
}

/** Anything with a `.complete()` that returns a gateway `ProxyResult` (ideProxy / tenantProxy). */
export type FinetuneJudgeService = JsonProxy;

const EVAL_SYSTEM_PROMPT = `You are an expert evaluator of fine-tuned language-model outputs.
Given instructions with their expected outputs and the model's actual outputs, judge quality.
Respond with ONLY a JSON object of the form:
{
  "score": 0.0-1.0,
  "code_correctness": 0.0-1.0,
  "reasoning_quality": 0.0-1.0,
  "hallucination_rate": 0.0-1.0,
  "details": "brief explanation"
}
Return ONLY the JSON object, no other text.`;

/** How many (example, output) pairs to send the judge — bounds cost + prompt size. */
const JUDGE_SAMPLE = 5;

/** A 0..1 rate the judge stated, or null when it stated none (never a made-up default). */
function rate(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? clamp(n, 0, 1) : null;
}

/**
 * Shape the judge's parsed reply into a clamped, structured result. Refuses a reply that is
 * not an object or carries no readable overall `score`; a missing sub-score stays null.
 */
export function readFinetuneEvaluation(value: unknown): FinetuneEvalResult | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const parsed = value as Record<string, unknown>;
  const score = rate(parsed.score);
  if (score === null) return null;
  return {
    score,
    code_correctness: rate(parsed.code_correctness),
    reasoning_quality: rate(parsed.reasoning_quality),
    hallucination_rate: rate(parsed.hallucination_rate),
    details: typeof parsed.details === 'string' ? parsed.details : '',
  };
}

/**
 * Run the judge over a sample of (expected, actual) pairs. Null when there is nothing to judge,
 * the gateway fails, or the reply is unreadable — the caller then records no `judge` metric.
 */
export async function evaluateFinetuneOutputs(
  service: FinetuneJudgeService,
  rows: readonly JudgedRow[],
  maxTokens = 1024,
): Promise<FinetuneEvalResult | null> {
  if (rows.length === 0) return null;
  const sample = rows.slice(0, JUDGE_SAMPLE);

  const evaluationPrompt = `Evaluate these model outputs against expected outputs:

${sample.map((ex, i) => `Example ${i + 1}:
Instruction: ${ex.instruction}${ex.input ? `\nContext: ${ex.input}` : ''}
Expected: ${ex.expected}
Actual: ${ex.actual || '(no output)'}`).join('\n\n')}

Provide scores for: overall quality (score), code correctness, reasoning quality, and hallucination rate.`;

  const out = await completeJson(
    { kind: 'proxy', proxy: service },
    {
      system: EVAL_SYSTEM_PROMPT,
      user: evaluationPrompt,
      temperature: 0,
      maxTokens,
      useCase: 'finetune_evaluation',
    },
    readFinetuneEvaluation,
  );
  return out.ok ? out.value : null;
}

/** The judge as `evaluateArtifact`'s optional `EvalJudge` port: its overall score, or null. */
export function finetuneJudge(service: FinetuneJudgeService): EvalJudge {
  return {
    async judge(rows) {
      const verdict = await evaluateFinetuneOutputs(service, rows);
      return verdict ? verdict.score : null;
    },
  };
}
