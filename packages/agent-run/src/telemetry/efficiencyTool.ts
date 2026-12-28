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
import { parseRunOutcomeTrace } from '@builderforce/learned-routing';
import { efficiencyBudgetsOf } from '@builderforce/agent-tools/run-delta';
import type { RunState } from '../contract.js';
import { turnScopeCount } from './runTally.js';
import { analyzeRunTrace, runTraceOf } from './runTrace.js';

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
      const limits = efficiencyBudgetsOf(budgets);
      const given = trace === undefined ? runTraceOf(state) : parseRunOutcomeTrace(trace);
      if (trace !== undefined && !given) throw new Error('trace must carry a spans array of { stage, ms, startedAt, step } entries');
      if (!given) return undefined;
      return { ...analyzeRunTrace(given, limits) };
    },
  };
  ports.set(state, port);
  return port;
}
