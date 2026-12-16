/**
 * The on-prem surface's pipeline-bench driver (docs/specs/pipeline-bench.md §4): one bench prompt through the REAL ticket entry,
 * `runOnPremAgent` → `openOnPremRun` → `openRun`, with only the model replaced by the bench's (`BenchModel.decorateTransport`,
 * through the adapter's own `transport` seam). The run's workspace is a temporary COPY of the prompt's fixture
 * (`benchWorkdir`), and its tools are the relay's own provider over it (`buildOnPremProvider`: node fs, the real shell, memory
 * and delegation), with ONE narrowing through the adapter's `decorateProvider` seam: the shell runs only the prompt's `verify`
 * command (every other command is refused by the shell's own `authorize` step, and background jobs are off). Its sinks are the
 * relay's own (`relayRunSinks`), and its spans are read back from the durable audit rows those sinks persist
 * (`WORKFLOW_AUDIT_CATEGORY`) by the ONE reader (D6). A sub-agent runs on its own lane of the bench's model (`childTransport`). Nothing reaches a relay or the gateway: the live frames are dropped and
 * the outcome row is kept here instead of reported. Measurement only.
 *
 * Still the bench's, and why: the memory port. On-prem memory is the gateway's SSM memory service (`buildNodeMemory`), which
 * exists only on a gateway started with a model checkpoint; the bench host has none, so the provider carries no memory.
 */

import { BENCH_LANES, type BenchDriver } from "@builderforce/pipeline-bench/contract";
import { runBenchDriver, type BenchWorkdir } from "@builderforce/pipeline-bench/driver-kit";
import type { CapabilityProvider, ShellCapability } from "@builderforce/agent-tools";
import type { RunOutcomeRow } from "@builderforce/agent-run";
import type { ToolAuditEvent } from "../infra/builderforce-relay-outboxes.js";
import { runOnPremAgent } from "./onPremAdapter.js";
import { relayRunSinks } from "./relayRunSinks.js";

export interface OnPremBenchOptions {
  /** A provider to run the tools on instead of the relay's node provider over the fixture copy (a unit test's in-memory one). */
  capabilities?: () => CapabilityProvider;
}

const refusal = (command: string): string => `The bench runs only the prompt's verify command here, not "${command}".`;

/** The real shell, narrowed to the prompt's verify command: refused through the shell's own `authorize`, and no background jobs. */
export function verifyOnlyShell(shell: ShellCapability, workdir: Pick<BenchWorkdir, "allows">): ShellCapability {
  const { start: _start, poll: _poll, kill: _kill, ...foreground } = shell;
  return {
    ...foreground,
    authorize: async (command, options) => {
      if (!workdir.allows(command)) return { allowed: false, reason: refusal(command) };
      return shell.authorize ? shell.authorize(command, options) : { allowed: true };
    },
    run: async (command, options) => (workdir.allows(command) ? shell.run(command, options) : { ok: false, error: refusal(command) }),
  };
}

export function onPremBenchDriver(options: OnPremBenchOptions = {}): BenchDriver {
  return {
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
      // The relay's sinks as they are; the dispatched calls are read off the trace frames they are handed.
      const sinks = { ...relay, onToolUse: (tool: string, id: string, args: unknown) => { recorder.tool(tool); relay.onToolUse(tool, id, args); } };
      const abortController = new AbortController();
      return {
        stop: () => abortController.abort(),
        async run() {
          const result = await runOnPremAgent({
            prompt: prompt.prompt,
            cwd: workdir!.root,
            // Unused: the bench's transport replaces the gateway one.
            anthropicBaseUrl: "http://bench.invalid/llm",
            gatewayAuthKey: "bench",
            abortController,
            transport: recorder.transport(model.decorateTransport()),
            // Each sub-agent answers on its own lane (`child:<n>`, in spawn order), never on the owner's ordinals.
            childTransport: (n) => recorder.transport(model.forLane(BENCH_LANES.child(n)).decorateTransport()),
            ...(options.capabilities ? { capabilities: options.capabilities() } : {}),
            decorateProvider: (provider) => (provider.shell ? { ...provider, shell: verifyOnlyShell(provider.shell, workdir!) } : provider),
          }, sinks);
          return { outcomeText: result.ok ? result.text : "", ...(outcomeRow ? { outcomeRow } : {}), ...(result.ok || result.cancelled ? {} : { error: result.text }) };
        },
        readSpans: () => recorder.reader.readAuditRows(audits),
      };
    }, { workdir: true }),
  };
}

export const onPremBench: BenchDriver = onPremBenchDriver();
