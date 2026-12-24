/**
 * The ONLY place the parity harness excuses a difference between a run's record and the one stored for its scenario (`snapshots/`). Every rule below
 * is named with the reason it is not a behavioural difference. Adding a rule widens what the suite
 * cannot see: a rule that hides something the agent decides is a defect in this file, not a feature.
 *
 *  1–5. Ids, wall-clock instants, measured durations, ISO instants in text and epoch run clocks are masked by the shared
 *     `normalise` (`@builderforce/pipeline-bench/wire-mask`, where those rules are documented); the bench hashes requests with it.
 *  6. The wire's own defaults (`wireEquivalent`). The request options are compared as the gateway body
 *     `streamChatCompletion.ts` builds from them, so an option that body omits or defaults is equal to its absence:
 *     `modelStrict: false`, or true with no `model` (`strict` is set only when true AND a model is named), `maxTokens` absent (`max_tokens` defaults to 4096),
 *     `reasoning: off` (the key is omitted), an empty `tools` list (omitted), `tool_choice` absent beside tools
 *     (`auto`), an empty `metadata`. A DIFFERENT value (16384 against 4096) is not touched.
 *
 *  7. The agent's uniform telemetry (`withoutUniformTelemetry`, approved by the coordinator, PRD 35 section 8.2). On a graded run the
 *     agent's outcome row carries 19 optional fields the stored (old loop) row has no place for: entryPoint, toolCalls, toolErrors, tokens,
 *     cacheReadTokens, compactions, stallRecoveries, escalations, coveredReadStubs, shellFileReads, repoErrors, contextPackTokens,
 *     unkeptReadyClaims, verify, firstSpawnTurn, modelPreflight, progressTrips, trace, efficiency (the run's own span trace and its
 *     efficiency report, migrations 1427 / 0041). They are the agent's own telemetry and exist only on the agent, so they are
 *     dropped from `outcome.reported[]`. Every field the stored row also carries (steps, model, source, merged,
 *     terminalStatus, clientRunId, ...) is compared as it is: a wrong `steps` stays a failure.
 *  8. `agentOnly.recorded` (the agent's `reportRunRecord`, for a run with no grade) is not compared with the stored record, which has no such
 *     report; the suites assert instead that no run reports twice (`atMostOneReportPerRun`).
 *  9. The utility role on summary requests (`wireEquivalent`, PRD 42 C1, archived in DONE.md). The agent stamps `role: 'utility'` on the
 *     summarizer/fold request so the gateway can route it to the utility tier; the stored (old loop) request has no such field. Only
 *     `role === 'utility'` on a request the harness marked `summary: true` is dropped; any other role, or a utility role on a
 *     non-summary request, is still a difference.
 * 10. The role table's temperature (`wireEquivalent`, pipeline-bench D4). The agent now sends the sampling its model policy decided
 *     (`ModelRequest.sampling`); the stream, given none, sends the SAME table's value for the request's role (`samplingFor`). So a
 *     `temperature` equal to the table's value for that role, with no `topP`, is the body its absence builds. A different value
 *     (an operator's override) is still a difference.
 *
 * Nothing else is normalised: not message order, not step numbers, not counts, not wording.
 */

import { samplingFor } from '@builderforce/agent-run';
import { DEFAULT_MAX_TOKENS } from '../../effort';

/** Rule 6: one request's options reduced to what the gateway body would carry. */
export function wireEquivalent<T extends Record<string, unknown>>(call: T): T {
  const out: Record<string, unknown> = { ...call };
  if (out.modelStrict === false || (out.modelStrict === true && !out.model)) delete out.modelStrict;
  if (out.maxTokens === undefined) out.maxTokens = DEFAULT_MAX_TOKENS;
  if ((out.reasoning as { level?: string } | undefined)?.level === 'off') delete out.reasoning;
  if (Array.isArray(out.tools) && out.tools.length === 0) delete out.tools;
  if (out.tools !== undefined && out.tool_choice === undefined) out.tool_choice = 'auto';
  if (out.metadata && Object.keys(out.metadata as object).length === 0) delete out.metadata;
  // rule 10 (D4), before rule 9 drops the role it is read against.
  if (out.topP === undefined && out.temperature === samplingFor(typeof out.role === 'string' ? out.role : undefined).temperature) delete out.temperature;
  if (out.summary === true && out.role === 'utility') delete out.role; // rule 9 (PRD 42 C1)
  return out as T;
}

const UNIFORM_TELEMETRY = [
  'entryPoint', 'toolCalls', 'toolErrors', 'tokens', 'cacheReadTokens', 'compactions', 'stallRecoveries', 'escalations',
  'coveredReadStubs', 'shellFileReads', 'repoErrors', 'contextPackTokens', 'unkeptReadyClaims', 'verify', 'firstSpawnTurn',
  'modelPreflight', 'progressTrips', 'trace', 'efficiency',
] as const;

/** Rule 7: the outcome rows without the agent's uniform telemetry. */
export function withoutUniformTelemetry<T extends { outcome: { reported: unknown[] } }>(record: T): T {
  const reported = record.outcome.reported.map((row) => {
    const copy = { ...(row as Record<string, unknown>) };
    for (const k of UNIFORM_TELEMETRY) delete copy[k];
    return copy;
  });
  return { ...record, outcome: { ...record.outcome, reported } };
}

