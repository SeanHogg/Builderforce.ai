/**
 * telemetry/efficiencyTool — binds agent-tools' `analyze_run_efficiency` to the ONE analyzer (`runTrace.analyzeRunTrace`, run-delta's
 * efficiency rules with the workflow registry's scopes). agent-tools cannot import run-delta (run-delta depends on it), so the
 * engine passes this port on every registry dispatch (`runTurn.dispatchCallCore`). With no trace argument it analyzes the calling
 * run's OWN spans so far (`runTraceOf(state)`); a handed-in trace is validated and bounded by learned-routing's
 * `parseRunOutcomeTrace` first, and handed-in budgets must be finite non-negative numbers, so a malformed argument throws (the
 * registry answers it as a tool error) instead of being analyzed as if it were evidence.
 *
 * The port is built ONCE per run state and cached on it (a WeakMap, like the run's other per-run caches), never per dispatch.
 */
import type { RunEfficiencyPort } from '@builderforce/agent-tools';
import { isRecord, parseRunOutcomeTrace } from '@builderforce/learned-routing';
import type { EfficiencyBudgets } from '@builderforce/agent-tools/run-delta';
import type { RunState } from '../contract.js';
import { turnScopeCount } from './runTally.js';
import { analyzeRunTrace, runTraceOf } from './runTrace.js';

/** A finite, non-negative number. */
const isAmount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/** The numeric budgets run-delta reads (`EfficiencyBudgets`), each optional. */
const NUMERIC_BUDGETS = ['orchestrationP50Ms', 'telemetryWritesPerRun'] as const;

/** Handed-in budgets, validated: every value a finite non-negative number (the per-module shares too). Throws otherwise. */
function budgetsOf(v: unknown): EfficiencyBudgets | undefined {
  if (v === undefined) return undefined;
  if (!isRecord(v)) throw new Error('budgets must be an object');
  const budgets: EfficiencyBudgets = {};
  for (const [key, value] of Object.entries(v)) {
    if ((NUMERIC_BUDGETS as readonly string[]).includes(key)) {
      if (!isAmount(value)) throw new Error(`budgets.${key} must be a finite non-negative number`);
      budgets[key as (typeof NUMERIC_BUDGETS)[number]] = value;
    } else if (key === 'hotspotSelfShare') {
      if (!isRecord(value) || !Object.values(value).every(isAmount)) throw new Error('budgets.hotspotSelfShare must map module prefixes to finite non-negative numbers');
      budgets.hotspotSelfShare = value as Record<string, number>;
    } else {
      throw new Error(`budgets.${key} is not a budget`);
    }
  }
  return budgets;
}

const ports = new WeakMap<RunState, RunEfficiencyPort>();

/** The port for one run: its own trace by default, or a handed-in one after validation. Built once per state. */
export function runEfficiencyPortOf(state: RunState): RunEfficiencyPort {
  let port = ports.get(state);
  if (port) return port;
  port = {
    counters() {
      const tally = state.telemetry;
      if (!tally || tally.partial) return undefined;
      const modelTurns = turnScopeCount(tally);
      return {
        modelTurns, toolCalls: tally.callsDispatched, retries: tally.retriedRequests,
        // Legacy usage tallies cannot distinguish missing usage from a reported zero.
        tokens: modelTurns !== undefined && modelTurns === (tally.usageReports ?? 0) ? tally.tokens : undefined,
      };
    },
    analyze(trace, budgets) {
      const limits = budgetsOf(budgets);
      const given = trace === undefined ? runTraceOf(state) : parseRunOutcomeTrace(trace);
      if (trace !== undefined && !given) throw new Error('trace must carry a spans array of { stage, ms, startedAt, step } entries');
      if (!given) return undefined;
      return { ...analyzeRunTrace(given, limits) };
    },
  };
  ports.set(state, port);
  return port;
}
