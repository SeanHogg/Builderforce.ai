/**
 * cloudRunPolicy — the policy DATA of a cloud run (PRD 35 WS3): what the board compiled, the run's lever set, the shared
 * code-change set and the run's sampling inputs. Data only — the agent decides what it means. Split out of `cloudAdapter.ts`
 * so the policy is read (and tested) without the adapter's port graph.
 */
import { CODE_CHANGE_TOOLS, DEFAULT_READS_BEFORE_NUDGE, asksForSubagents, samplingPolicy, type RunPolicy } from '@builderforce/agent-run';
import { isCostLeverOn, type CostLeverId } from '@builderforce/cost-levers';
import type { CloudRunHost } from './cloudRunHost';

/** The cost levers this surface honours, resolved through the one gate (`@builderforce/cost-levers`) — never by entry point. */
const RUN_LEVERS: readonly CostLeverId[] = [
  'a3_progress_detector', 'd7_deterministic_handlers', 'd8_parallel_tool_calls', 'd1_verifier_cascade',
  'c2_observation_masking', 'c3_task_state', 'c9_price_tier_budget',
];

/** The policy data the board compiled, and the run's lever set. Data only — the agent decides what it means. */
export function policyOf(host: CloudRunHost): RunPolicy {
  const { opts, env, refs } = host;
  return {
    entryPoint: 'cloud',
    toolScope: 'ticket',
    role: host.runRole,
    levers: RUN_LEVERS.filter((id) => isCostLeverOn(env, id, refs.tenantId)),
    budgets: {},
    // The run-start pick is a SEED for the model policy (`modelStart.model`), never a pin the agent asks for as-is.
    inference: 'hybrid',
    // The declared checks run once after the finish is accepted, as a best-effort note (`cloudRunTail`) — not a gate.
    verify: 'none',
    ...(opts.requiredSignoff ? { signoff: opts.requiredSignoff } : {}),
    approvalGates: opts.policyGates ?? [],
    // The ticket's OWN words — not the rendered PRD / facts envelope the prompt carries, which can name sub-agents without asking for them.
    delegation: { requested: asksForSubagents(`${host.taskRow.title}\n${host.taskRow.description ?? ''}`), readsBeforeNudge: DEFAULT_READS_BEFORE_NUDGE },
    // Nothing left to try ends the run with what it said; whatever it committed still ships.
    stallExhausted: 'finish',
    // The project's ship policy (PRD 48 §4.1): descriptive — the prompt states it, the tool gate enforces it.
    ...(opts.shipPolicy ? { ship: opts.shipPolicy } : {}),
    // The ONE code-change set (D4): a planning run's first edit moves it to `code` here exactly as on every other surface.
    codeChangeTools: CODE_CHANGE_TOOLS,
    // The run's sampling inputs (D4), for the model policy's ONE rule (`samplingFor`): the operator's (a tenant model's / Run-now
    // `genParams`) on every role; the persona's temperature on the `chat` role only. None set ⇒ the role table.
    ...samplingPolicy({ temperature: host.genParams.temperature, topP: host.genParams.topP, personaTemperature: opts.execParams?.temperature }),
    modelStart: {
      model: host.pick.model,
      strict: host.pick.strict,
      ...(host.reviewPin ? { phaseModels: { review: host.reviewPin } } : {}),
    },
  };
}
