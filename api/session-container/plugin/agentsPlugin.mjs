/**
 * The launcher page's `agents` plugin INSIDE the session container (WC-G019). Built by `buildPlugin.mjs` into
 * `plugins/agents.js` (a browser ES module the runtime's own launcher serves from its page origin) — the container's
 * counterpart of the VS Code host's plugin (`clients/vscode/src/composerCommands/launcherAgents/plugin.ts`), headless:
 * no Agent World panel, the manifest's workforce runs through `createWorkforceRuntime` (the runtime's lifecycle and its
 * `runtime.workforce_*` tools), on the engine `@builderforce/agent-workforce/browser` shares with every browser host.
 *
 * What it adds for the container:
 *  - `globalThis.__BF_WORKFORCE__.call(tool, args)`: the ONE handler the server's `/workforce/call` reaches (Playwright
 *    `page.evaluate`) — the cloud tools and the browser tools are answered by the same `runtime.call`;
 *  - `globalThis.__BF_SCHEDULED_RUN__`: the run's report once the workforce is idle (`workforceRunReport`), the global
 *    the server polls — set exactly once.
 */
import { browserCapabilityRegistry, createWorkforceCapability, createWorkforceRuntime, loadCapabilities, workforceHostServices } from '@seanhogg/builderforce-webcontainers/agents';
import { declaresAgents, reviewUnattended } from '@builderforce/agent-workforce';
import { browserWorkforceEngine, relayFetchSource } from '@builderforce/agent-workforce/browser';
import { withRunScope, workforceRunReport } from '../runReport.mjs';

const RESULT_GLOBAL = '__BF_SCHEDULED_RUN__';
const HOST_GLOBAL = '__BF_WORKFORCE__';

function reportOnce(report) {
  if (globalThis[RESULT_GLOBAL]) return;
  globalThis[RESULT_GLOBAL] = report;
}

export async function activate(context) {
  if (!declaresAgents(context.manifest)) {
    reportOnce({ status: 'failed', detail: "the app's manifest declares no agents" });
    return;
  }
  const runtime = createWorkforceRuntime({
    engine: browserWorkforceEngine,
    services: () => workforceHostServices({
      manifest: context.manifest,
      environment: context.environment,
      runtime: context.runtime,
      application: context.application,
      shield: context.shield,
      environmentPort: (agent) => context.environmentPort(agent),
      durable: context.state.checkpoints === 'durable',
      relay: context.hostRelay,
      fetchSource: relayFetchSource(context.hostRelay),
      report: (kind, subject, text) => context.report({ kind, subject, text }),
    }),
  });
  // Tool calls are answerable as soon as the runtime exists (before launch they answer `not-launched`).
  globalThis[HOST_GLOBAL] = { call: (tool, args) => runtime.call(tool, args) };
  context.signal.addEventListener('abort', () => { delete globalThis[HOST_GLOBAL]; });

  try {
    const lifecycle = await loadCapabilities(
      browserCapabilityRegistry([createWorkforceCapability(runtime, { kickoff: context.config?.autostart === true, stopReason: 'The session run ended.' })]),
      ['workforce'],
    );
    await lifecycle.activate();
    context.signal.addEventListener('abort', () => { void lifecycle.deactivate(); });
  } catch (error) {
    context.report({ kind: 'error', subject: 'agents', text: `the workforce could not start: ${error instanceof Error ? error.message : String(error)}` });
    reportOnce({ status: 'failed', detail: `the workforce could not start: ${error instanceof Error ? error.message : String(error)}` });
    return;
  }
  const session = runtime.current();
  if (!session) {
    reportOnce({ status: 'failed', detail: 'the manifest declares agents but no `ai` resource for them to think with' });
    return;
  }
  // The manifest's agent cron triggers assign their agent work while this page holds the schedule lock.
  const unbind = context.schedule.bind({ agent: runtime.fireAgentTrigger });
  context.signal.addEventListener('abort', unbind);

  const { workforce, grants } = session;
  if (grants?.state() === 'pending') {
    // No person is here: the schedule's owner pre-approved a grant set when saving it (WC-G020). The run accepts EXACTLY
    // that set (`reviewUnattended`); a manifest that now asks for more is declined — "needs re-approval", never a hang.
    const review = await reviewUnattended(grants, context.config?.approvedGrants);
    if (review.status === 'refused') {
      reportOnce({ status: 'failed', detail: review.detail });
      return;
    }
    if (review.status === 'activation-failed') {
      reportOnce(workforceRunReport({ grants: 'failed', assignments: [] }));
      return;
    }
  }
  try {
    await workforce.idle();
    reportOnce(withRunScope(workforceRunReport({ grants: grants?.state(), assignments: workforce.assignments() }), context.config));
  } catch (error) {
    reportOnce({ status: 'failed', detail: `the workforce failed: ${error instanceof Error ? error.message : String(error)}` });
  }
}
