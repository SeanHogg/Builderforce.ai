/**
 * The on-prem surface's pipeline-bench driver (docs/specs/pipeline-bench.md §4): one bench prompt through the REAL ticket entry,
 * `runOnPremAgent` → `openOnPremRun` → `openRun`, with only the model replaced by the bench's (`BenchModel.decorateTransport`,
 * through the adapter's own `transport` seam). The run's workspace is a temporary COPY of the prompt's fixture
 * (`benchWorkdir`), and its tools are the relay's own provider over it (`buildOnPremProvider`: node fs, the real shell, memory
 * and delegation), with ONE narrowing through the adapter's `decorateProvider` seam: the shell runs only the prompt's `verify`
 * command (every other command is refused by the shell's own `authorize` step with the kit's ONE refusal, and background
 * jobs are off). Its sinks are the relay's own (`relayRunSinks`), and its closed spans are read live off the event port's `onWorkflow`
 * by the ONE reader (D6); the relay persists none. The calls are read off the run's own event stream (the
 * adapter's `decorateEvents` seam), each blocked from its own result. A sub-agent runs on its own lane of the bench's model
 * (`childTransport`), and its calls are read off ITS event stream (the same seam, handed the child's spawn index) on that lane.
 * Nothing reaches a relay or the gateway: the live frames are dropped and the outcome row is kept here instead of reported.
 * Measurement only.
 *
 * Still the bench's, and why: the memory port. On-prem memory is the gateway's SSM memory service (`buildNodeMemory`), which
 * exists only on a gateway started with a model checkpoint; the bench host has none, so the provider carries no memory.
 */

import { BENCH_LANES, type BenchDriver } from "@builderforce/pipeline-bench/contract";
import { FIXTURE_SHIP_POLICY, benchRefusal, ownSpanRows, runBenchDriver, type BenchWorkdir } from "@builderforce/pipeline-bench/driver-kit";
import type { ShellCapability } from "@builderforce/agent-tools";
import type { RunOutcomeRow } from "@builderforce/agent-run";
import type { ToolAuditEvent } from "../infra/builderforce-relay-outboxes.js";
import { runOnPremAgent } from "./onPremAdapter.js";
import { relayRunSinks } from "./relayRunSinks.js";
import type { OnPremRunSinks } from "./onPremEvents.js";

/**
 * The real shell, narrowed to the prompt's verify command; no background jobs. Any other command is refused with the kit's ONE
 * refusal: a `run_command` call at the shell's own `authorize` step, another tool's command (a git tool runs the shell
 * directly) at `run`. The refusal lands in the refused call's OWN result, which is what records that call, and only that
 * call, blocked: an owner and its sub-agents share this shell, and nothing here is told which call asked.
 */
export function verifyOnlyShell(shell: ShellCapability, workdir: Pick<BenchWorkdir, "allows">): ShellCapability {
  const { start: _start, poll: _poll, kill: _kill, ...foreground } = shell;
  return {
    ...foreground,
    authorize: async (command, options) => {
      if (!workdir.allows(command)) return { allowed: false, reason: benchRefusal(command) };
      return shell.authorize ? shell.authorize(command, options) : { allowed: true };
    },
    run: async (command, options) => (workdir.allows(command) ? shell.run(command, options) : { ok: false, error: benchRefusal(command) }),
  };
}

export const onPremBench: BenchDriver = {
  surface: "on-prem",
  start: (prompt, model, signal) => runBenchDriver("on-prem", prompt, signal, ({ recorder, workdir }) => {
    const audits: ToolAuditEvent[] = [];
    let outcomeRow: RunOutcomeRow | undefined;
    const relay = relayRunSinks({
      sendToRelay: () => undefined,
      emitAudit: (event) => { audits.push(event); },
      persistAudit: (event) => { audits.push(event); },
      reportOutcome: (row) => { outcomeRow = row; },
    });
    // The relay writes no span rows: the run's closed spans (its own and each sub-agent's) are read live off the event port's `onWorkflow`.
    const { forChild } = relay;
    const sinks: OnPremRunSinks = {
      ...relay,
      onWorkflow: recorder.closedSpans,
      ...(forChild ? { forChild: (label: string) => ({ ...forChild(label), onWorkflow: recorder.closedSpans }) } : {}),
    };
    const abortController = new AbortController();
    return {
      stop: () => abortController.abort(),
      async run() {
        const result = await runOnPremAgent({
          prompt: prompt.prompt,
          cwd: workdir!.root,
          shipPolicy: FIXTURE_SHIP_POLICY,
          ...(model.pin ? { model: model.pin, modelStrict: true } : {}),
          // Unused: the bench's transport replaces the gateway one.
          anthropicBaseUrl: "http://bench.invalid/llm",
          gatewayAuthKey: "bench",
          abortController,
          transport: recorder.transport(model.decorateTransport()),
          // Each sub-agent answers on its own lane (`child:<n>`, in spawn order), never on the owner's ordinals.
          childTransport: (n) => recorder.transport(model.forLane(BENCH_LANES.child(n)).decorateTransport()),
          decorateProvider: (provider) => (provider.shell ? { ...provider, shell: verifyOnlyShell(provider.shell, workdir!) } : provider),
          // The relay's sinks keep every event; the dispatched calls are recorded off them, the run's on `main`, each
          // sub-agent's on its own lane (`child:<n>`, in spawn order).
          decorateEvents: recorder.laneEvents,
        }, sinks);
        return { outcomeText: result.ok ? result.text : "", ...(outcomeRow ? { outcomeRow } : {}), ...(result.ok || result.cancelled ? {} : { error: result.text }) };
      },
      readSpans: () => {
        // The run's trace rides on its own outcome row. The write-amplification regression guard: what the host WROTE for it
        // (its own span rows) is counted here, a measured 0.
        recorder.noteEfficiency({ telemetryWrites: ownSpanRows(audits) });
      },
    };
  }, { workdir: true }),
};
