import { reportCaughtError } from '../observability/caughtErrorReporter';
/**
 * Evermind teacher-distillation — turn ANY frontier LLM into a teacher whose
 * exemplar answers train a project's self-learning Evermind.
 *
 * The producer path (`/evermind/learn-text`) feeds the coordinator a run entry.
 * When a project's manager has pinned a `teacher_model` (any gateway model — Opus,
 * Mistral, GLM, …), the coordinator distils through it:
 *   - with the run's TASK PROMPT (threaded from the producer) → the teacher ANSWERS
 *     the task and the SSM learns `(task → ideal answer)` — true prompt→response
 *     distillation;
 *   - without a prompt (older producers) → the teacher REFINES the run OUTPUT and the
 *     SSM learns `(run context → ideal version)`.
 * Either way the recipe is the memory package's `DistillationEngine` (see
 * `evermindDistillation.ts`); this module is its TEACHER — a strict-pinned call through
 * the METERED gateway so any vendor is reachable and the call is billed — plus the
 * budget gate and fault breaker around it.
 *
 * Cost-gated: a teacher call spends frontier tokens, so it is skipped when the tenant
 * is out of token budget ({@link getTenantTokenAvailability} — the SAME cap the
 * gateway's `enforceTokenCaps` and the consumption meter enforce). Best-effort by
 * contract: a skipped/failed teacher falls back to raw-text adaptation, so the run's
 * learning contribution is never lost — only un-distilled.
 */
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { llmProxyForPlan, readProxyChoice } from './LlmProxyService';
import { tenantMayRunAutonomously } from './tenantTokenAvailability';
import { resolveTenantLlmCredentials } from './tenantProviderKeyService';
import { isRoutableModel } from './vendors/registry';
import type { DeferredLlmRequest } from './batch/batchTypes';
import { errorMessageOf } from '../../domain/shared/errors';

/** Max chars of task/run text handed to the teacher (bounds prompt/token cost). */
export const TEACHER_INPUT_MAX_CHARS = 4000;
/** Max exemplar tokens the teacher may return (bounds output cost). */
export const TEACHER_MAX_OUTPUT_TOKENS = 1024;
/** Min exemplar length worth adapting on — a one-liner is not a teaching signal. */
export const TEACHER_MIN_OUTPUT_CHARS = 40;

/** How the teacher is prompted: answer a task, or refine a produced output. */
export type TeacherMode = 'answer' | 'refine';

const TEACHER_SYSTEM: Record<TeacherMode, string> = {
  // The prompt-threaded path: teach the (task → ideal answer) mapping.
  answer:
    'You are a senior software engineer acting as a TEACHER for a smaller model. ' +
    'You will be given a coding task or ticket. Produce the IDEAL solution: correct, ' +
    'concise, idiomatic, and complete, exactly as an expert would deliver it. Keep code ' +
    'as code and prose as prose. Do NOT add commentary, preamble, or meta-explanation — ' +
    'output only the exemplary solution itself.',
  // The output-only fallback: teach the ideal version of what the agent produced.
  refine:
    'You are a senior software engineer acting as a TEACHER for a smaller model. ' +
    'You will be shown the raw output of an autonomous coding-agent run. Produce the ' +
    'IDEAL version of that work: correct, concise, idiomatic, and complete, exactly as ' +
    'an expert would have written it. Keep code as code and prose as prose. Do NOT add ' +
    'commentary, preamble, or meta-explanation — output only the exemplary content itself.',
};

/**
 * THE teacher request — the system prompt for the mode, the bounded input and the output
 * cap. One builder for the synchronous call below and the deferred (batch) job, so a
 * batched exemplar is asked for in exactly the words a synchronous one is.
 */
export function teacherRequest(mode: TeacherMode, input: string): DeferredLlmRequest {
  return {
    messages: [
      { role: 'system', content: TEACHER_SYSTEM[mode] },
      { role: 'user', content: input.trim().slice(0, TEACHER_INPUT_MAX_CHARS) },
    ],
    temperature: 0.2,
    maxTokens: TEACHER_MAX_OUTPUT_TOKENS,
  };
}

interface TeacherExemplar {
  /** The frontier model that actually produced the exemplar. */
  model: string;
  /** The exemplar text to adapt the SSM on. */
  output: string;
}

/**
 * Why a teacher call produced no exemplar. Every one of these used to collapse into a
 * bare `null` that the coordinator silently swallowed — so a teach-a-task whose teacher
 * never answered looked IDENTICAL in the console to one that worked, because the
 * fallback re-recorded the raw input (== the task) as the "Learned" text. Naming the
 * cause is what makes a broken teacher diagnosable instead of invisible.
 */
export type TeacherFailureReason =
  /** The input was below the length worth spending a frontier call on. */
  | 'input_too_short'
  /** The gateway answered 4xx/5xx (bad model pin, no credit, vendor down). */
  | 'gateway_error'
  /** The teacher replied, but with less than {@link TEACHER_MIN_OUTPUT_CHARS}. */
  | 'empty_output'
  /** The call threw (network, abort, malformed payload). */
  | 'exception';

/** The outcome of one teacher call — an exemplar, or the REASON there isn't one. */
type TeacherResult =
  | { ok: true; exemplar: TeacherExemplar }
  | { ok: false; reason: TeacherFailureReason; detail?: string };

/**
 * Ask a frontier `teacherModel` for an exemplar given `input` (a task prompt in
 * `answer` mode, or a run output in `refine` mode). Strict-pins the chosen model (no
 * silent substitution — a manager who picks Opus gets Opus or nothing) and routes
 * through the premium gateway pool so any vendor (Anthropic / Mistral / OpenRouter /
 * …) is reachable and metered. Never throws: every failure comes back as a NAMED
 * {@link TeacherFailureReason} so the caller can both fall back to raw-text adaptation
 * AND record why distillation didn't happen.
 */
export async function generateTeacherExemplar(
  env: Env,
  tenantId: number,
  teacherModel: string,
  input: string,
  mode: TeacherMode = 'refine',
  signal?: AbortSignal,
): Promise<TeacherResult> {
  const model = teacherModel.trim();
  const text = input.trim();
  if (!model || text.length < 20) return { ok: false, reason: 'input_too_short' };

  try {
    // Thread the tenant's connected BYO account so a strict-pinned frontier teacher
    // resolves on THEIR OWN account (subscription/api-key, $0 to us) when they have
    // one — matching the "BYO funds frontier" rule. Absent → the funded premium pool.
    const creds = await resolveTenantLlmCredentials(env, tenantId).catch((error: unknown) => {
      // Unreadable credentials → the funded pool, exactly as a tenant with none.
      reportCaughtError(error, { source: 'application/llm/evermindTeacher.ts', operation: 'generateTeacherExemplar', level: 'warning', context: { tenantId } });
      return { anthropicOAuthToken: null, vendorKeys: {}, configuredProviders: [], unresolvedReasons: {}, vendorPriority: [] };
    });
    const hasVendorKeys = Object.values(creds.vendorKeys).some(Boolean);
    const request = teacherRequest(mode, text);
    const result = await llmProxyForPlan(env, 'pro', true, {
      ...(creds.anthropicOAuthToken ? { anthropicOAuthToken: creds.anthropicOAuthToken } : {}),
      ...(hasVendorKeys ? { tenantVendorKeys: creds.vendorKeys } : {}),
    }).complete(
      {
        model,
        modelStrict: true,
        messages: request.messages,
        temperature: request.temperature,
        max_tokens: request.maxTokens,
        useCase: 'task_execution',
      },
      undefined,
      undefined,
      signal,
    );
    if (result.response.status >= 400) {
      return { ok: false, reason: 'gateway_error', detail: `HTTP ${result.response.status}` };
    }
    // Too short to teach from is the distillation gate's call (`qualityGate.minLength`
    // = TEACHER_MIN_OUTPUT_CHARS), not the transport's.
    const { content: output } = await readProxyChoice(result);
    return { ok: true, exemplar: { model: result.resolvedModel || model, output } };
  } catch (err) {
    return { ok: false, reason: 'exception', detail: errorMessageOf(err) };
  }
}

/**
 * Why a teacher distillation didn't happen (the entry still learns, un-distilled).
 * `not_pinned` = no manager ever chose a teacher; `budget_exhausted` = one IS pinned
 * but the tenant is out of platform tokens — two very different fixes, so they must
 * never collapse into one reason. The rest are {@link TeacherFailureReason} verbatim.
 */
export type TeacherSkipReason = 'not_pinned' | 'budget_exhausted' | 'cooling' | 'unroutable' | TeacherFailureReason;

/**
 * What a STORED learned-memory row may carry as its skip reason: every reason a live
 * distillation can produce, plus the two buckets the legacy-provenance backfill writes
 * for rows merged before provenance was recorded at all.
 *
 * They are deliberately separate from {@link TeacherSkipReason}: a live merge can never
 * emit them, and a backfill must never claim one of the real reasons (writing
 * `not_pinned` onto a row whose teacher state is genuinely unknown would assert a fact
 * nobody measured). `legacy` = "recorded before provenance existed, no teacher evidence
 * either way" — which the reader grades exactly as it graded a bare legacy row: self.
 * `unknown` = "provably a fault, cause not nameable" (the text/prompt echo).
 */
export type RecordedSkipReason = TeacherSkipReason | 'legacy' | 'unknown';

// ---------------------------------------------------------------------------
// Fault breaker
// ---------------------------------------------------------------------------

/**
 * How long a teacher that failed at the GATEWAY stands down before the next
 * alarm retries it.
 *
 * Distillation is a background enrichment, not a user-facing request: retrying a
 * dead teacher on every alarm buys nothing and costs a paid frontier call each
 * time. Without this, one project pinned to an unroutable id produced ~1,977
 * identical HTTP 503 faults in four days, one per alarm, none self-correcting.
 * A single cooldown window turns that into at most a couple of probes an hour,
 * and the pin still recovers on its own once the vendor does.
 *
 * Only `gateway_error` and `exception` cool: `input_too_short` and
 * `empty_output` are properties of THAT entry, not of the teacher, so cooling on
 * them would disable a perfectly healthy model.
 */
const TEACHER_FAULT_COOLDOWN_SECONDS = 30 * 60;

function teacherFaultKey(tenantId: number, model: string): string {
  return `evermind-teacher-fault:${tenantId}:${model}`;
}

/** Should this failure bench the teacher, or is it specific to one entry? */
function coolsTeacher(reason: TeacherFailureReason): boolean {
  return reason === 'gateway_error' || reason === 'exception';
}

/**
 * Bench a teacher that just failed at the gateway. Best-effort: without
 * AUTH_CACHE_KV there is no breaker and behaviour is unchanged (dev/test).
 */
export async function noteTeacherFault(
  env: Env,
  tenantId: number,
  model: string,
  reason: TeacherFailureReason,
): Promise<void> {
  const kv = env.AUTH_CACHE_KV;
  if (!kv || !coolsTeacher(reason)) return;
  try {
    await kv.put(teacherFaultKey(tenantId, model), reason, {
      expirationTtl: TEACHER_FAULT_COOLDOWN_SECONDS,
    });
  } catch (error) {
    reportCaughtError(error, {
      source: 'application/llm/evermindTeacher.ts',
      operation: 'noteTeacherFault',
      level: 'warning',
      context: { tenantId, model, reason },
    });
  }
}

/** Is this teacher currently benched by a recent gateway fault? */
async function isTeacherCooling(env: Env, tenantId: number, model: string): Promise<boolean> {
  const kv = env.AUTH_CACHE_KV;
  if (!kv) return false;
  try {
    return (await kv.get(teacherFaultKey(tenantId, model))) !== null;
  } catch (error) {
    // Fail OPEN: a KV blip must not disable learning.
    reportCaughtError(error, {
      source: 'application/llm/evermindTeacher.ts',
      operation: 'isTeacherCooling',
      level: 'warning',
      context: { tenantId, model },
    });
    return false;
  }
}

/** The effective teacher for an alarm: the model to use, or WHY there isn't one. */
export type EffectiveTeacher =
  | { model: string }
  | { model: null; reason: Extract<TeacherSkipReason, 'not_pinned' | 'budget_exhausted' | 'cooling' | 'unroutable'> };

/**
 * Resolve the EFFECTIVE teacher model for a coordinator alarm: the pinned model when
 * the tenant still has token budget, else null. Call this ONCE PER ALARM (not per run
 * entry) — the token-availability scan is a per-tenant usage aggregate that is
 * constant across the batch, so resolving it here keeps the alarm from re-scanning
 * for every queued run. A teacher call is a paid frontier completion, so an
 * out-of-budget tenant must not keep burning our pool (the SAME gate the gateway's
 * `enforceTokenCaps`, the consumption meter, and the autonomous cron use). Fails OPEN
 * (a usage-scan error keeps the teacher) so learning is never silently disabled by a
 * transient DB blip.
 *
 * BYO BYPASS: the our-pool budget gate does NOT apply to a tenant who connected their
 * OWN frontier account — their tokens fund the teacher, so an exhausted platform budget
 * must not disable distillation for them (the teacher call itself runs on their account,
 * see {@link generateTeacherExemplar}). When `env` is provided we check for a connected
 * BYO provider (cheap — provider+auth_type only, no secrets) and keep the teacher.
 */
export async function resolveEvermindTeacherModel(
  env: Env,
  db: Db,
  tenantId: number,
  teacherModel: string | null | undefined,
): Promise<EffectiveTeacher> {
  const model = (teacherModel ?? '').trim();
  if (!model) return { model: null, reason: 'not_pinned' };
  // An id that routes nowhere can NEVER succeed: dispatch falls back to the
  // default vendor, which has never heard of it, and returns 503 on every alarm
  // forever. The pin endpoint now refuses these, but rows predating that
  // validation still exist — and a 30-minute fault breaker only rations a call
  // that was always doomed. Treat it as unpinned so the entry still learns
  // un-distilled, and so the reason names the actual problem.
  if (!isRoutableModel(model)) return { model: null, reason: 'unroutable' };
  // Benched by a recent gateway fault — skip the call entirely rather than
  // spend another paid frontier request on a teacher that just failed.
  if (await isTeacherCooling(env, tenantId, model)) return { model: null, reason: 'cooling' };
  try {
    // A connected BYO frontier account funds the teacher itself → never budget-gate
    // it. ONE predicate, shared with both cron sweeps (`tenantMayRunAutonomously`):
    // this used to be the only place the bypass existed, which is why a BYO tenant's
    // SCHEDULED work stopped on a pool they were not spending.
    const { allowed } = await tenantMayRunAutonomously(db, tenantId, env);
    if (!allowed) return { model: null, reason: 'budget_exhausted' };
  } catch (error) {
    /* fail open — keep the teacher */
  
    reportCaughtError(error, { source: "application/llm/evermindTeacher.ts", operation: "resolveEvermindTeacherModel" });
  }
  return { model };
}

