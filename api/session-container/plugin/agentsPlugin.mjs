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
import { declaresAgents, foldDueWork, manifestAgentRef, reviewUnattended, runDueAgents, workforceChatEntry, workforceGrantsEntry, workforceRunReport } from '@builderforce/agent-workforce';
import { browserWorkforceEngine, relayAgentMemory, relayCanvasPort, relayFetchSource } from '@builderforce/agent-workforce/browser';
import { withRunScope } from '../runReport.mjs';

const RESULT_GLOBAL = '__BF_SCHEDULED_RUN__';
const HOST_GLOBAL = '__BF_WORKFORCE__';

/**
 * The workforce's chat messages, queued for the container to post (`globalThis.__BF_CHAT__.drain()`, read by
 * `chatPublisher.mjs`: the page is confined to loopback, so the posts are made by the Node side). WHICH events are
 * messages, their stable ids and the author's `manifest:<id>` ref are agent-workforce's (`chatEvents`) — the same reading
 * the web canvas's chat uses; nothing here decides what an agent says.
 */
function publishChat(workforce, grants, launchKey) {
  const queue = [];
  const push = (entry) => queue.push(entry.agentId ? { ...entry, authorRef: manifestAgentRef(entry.agentId) } : entry);
  for (const event of workforce.events.history()) {
    const entry = workforceChatEntry(event);
    if (entry) push(entry);
  }
  workforce.events.subscribe((event) => {
    const entry = workforceChatEntry(event);
    if (entry) push(entry);
  });
  /** Say the grant review's current step (each step of one review once: the entry id is per launch and state). */
  const sayGrants = () => {
    const state = grants?.active() ? 'active' : grants?.state();
    if (state) push(workforceGrantsEntry(launchKey, state));
  };
  sayGrants();
  globalThis.__BF_CHAT__ = { drain: () => queue.splice(0, queue.length) };
  return { sayGrants };
}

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
      // The run's platform call (the container's host attaches the schedule owner's session): agent memory is the platform's.
      memory: relayAgentMemory(context.hostRelay),
      // The run's PLATFORM project (the schedule's), never the container's per-run application id.
      ...(context.config?.projectId !== undefined ? { memoryScope: String(context.config.projectId) } : {}),
      // The run's BOARD (the session): granted `canvas.*` tools reach its persisted graph through the same relay (WC-G022).
      canvas: relayCanvasPort(context.hostRelay, context.config?.boardSessionId),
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
  const chat = publishChat(workforce, grants, context.config?.runId ?? 'run');
  if (grants?.state() === 'pending') {
    // No person is here: the schedule's owner pre-approved a grant set when saving it (WC-G020). The run accepts EXACTLY
    // that set (`reviewUnattended`); a manifest that now asks for more is declined — "needs re-approval", never a hang.
    const review = await reviewUnattended(grants, context.config?.approvedGrants);
    chat.sayGrants();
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
    // A wake for objects: direct exactly the agents their cards stand for (the team was not autostarted when the wake is
    // for objects only), and name every due object the container cannot run.
    // The API resolved the cards (`resolveDueObjects`); the run is agent-workforce's — the same one the board's Play uses.
    const due = await runDueAgents(workforce, context.config?.dueAgents ?? [], { unsupported: context.config?.unsupportedObjects ?? [] });
    await workforce.idle();
    const base = withRunScope(workforceRunReport({ grants: grants?.state(), assignments: workforce.assignments() }), context.config);
    reportOnce(foldDueWork(base, { ran: due.ran, total: due.ran + due.failures.length, failures: due.failures, noun: 'agent', verb: 'directed' }));
  } catch (error) {
    reportOnce({ status: 'failed', detail: `the workforce failed: ${error instanceof Error ? error.message : String(error)}` });
  }
}
