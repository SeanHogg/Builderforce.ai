/**
 * The launcher page's `agents` plugin (`createLocalLauncher({ plugins })`, `host.ts`): when the launched manifest
 * declares agents, it runs them as a workforce in the page and shows the Agent World beside the application — the
 * first view when the application has no page of its own (`capabilities.workforce.world.preview`).
 *
 * Built by esbuild into `out/bfwc/plugins/agents.js` (a browser ES module the page imports from its own origin); its
 * stylesheet is `@builderforce/agent-world`'s `WORKFORCE_CONTROL_CSS`, served beside it. Everything it does goes through what the
 * page hands it:
 *  - the model: the launch's AI relay (`hostRelay.forwardAi`) to the manifest's `ai` resource, the host attaching the
 *    signed-in session — no credential is ever in the page;
 *  - the environment: the page's `env.*` tool port per agent (allowlist, idempotency, Shield);
 *  - state: checkpoints in IndexedDB when the environment's state policy keeps them;
 *  - governance: the workforce's autonomy gates; a gate that blocks reaches the Shield as well as the world.
 * The lifecycle (launch, kickoff after the grants, stop with the page, scheduled agent fires) is the runtime's workforce
 * (`createWorkforceRuntime`, driven as the `workforce` capability); the engine it runs (relay transport, checkpoint store,
 * start) is `@builderforce/agent-workforce/browser`, shared with the web Studio's browser run. Its words are the host's
 * (`config.labels`, from the editor's l10n bundles).
 */
import type { LauncherPluginContext } from "@seanhogg/builderforce-webcontainers/launcher/server";
import { browserCapabilityRegistry, createWorkforceCapability, loadCapabilities, workforceHostServices } from "@seanhogg/builderforce-webcontainers/agents";
import { declaresAgents, readWorkforce, worldIsPrimary } from "@builderforce/agent-workforce";
import { bindManifestFollower, bindWorkforceSchedule, createManifestWorkforceRuntime, relayAgentMemory, relayFetchSource } from "@builderforce/agent-workforce/browser";
import { createWorldStore, formatLabel, makeDom, mapWorkforceEvent, mountWorkforceControls, type DeepPartial, type WorldLabels } from "@builderforce/agent-world";
import { launcherApprovalReader } from "./approvalReader";
import { AGENT_WORLD_REPORT_SUBJECT, OPEN_AGENT_WORLD_SUBJECT } from "./worldReport";

/** What the extension hands the plugin (`agentsPluginConfig.ts`). JSON only: it travels in `launch.json`. */
export interface AgentsPluginConfig {
  /** The panel's tab. */
  tab: string;
  openWorld?: string;
  /** Where what each agent does is set and saved: a launch has no session to save it to. */
  savedDuties?: string;
  approvalApplicationId?: string;
  /** `{message}`: the workforce could not start. */
  failed: string;
  /** `{message}`: an edited workforce budget could not be applied to the running workforce. */
  budgetFailed: string;
  /** The manifest has agents but no `ai` resource, or the launch has no model relay. */
  noModel: string;
  /** Start the workforce on its objectives once the person accepts its grants. Default: a person presses start. */
  autostart?: boolean;
  /** The Builderforce project the workspace is linked to (qualifies the agents' platform memory). Absent: unlinked. */
  projectId?: string;
  /** The editor's display language (`vscode.env.language`): the world formats numbers, money and times in it. Absent: the page's. */
  locale?: string;
  labels: DeepPartial<WorldLabels>;
}

export async function activate(context: LauncherPluginContext): Promise<void> {
  const config = context.config as AgentsPluginConfig;
  if (!declaresAgents(context.manifest)) return;
  const element = document.createElement("div");
  // `bfw`: the scope that gives the button and the hint below the controls' own tokens.
  element.className = "bf-agents-panel bfw";
  const primary = worldIsPrimary(readWorkforce(context.manifest), context.hasPreview);
  const open = () => context.report({ kind: "diagnostics", subject: OPEN_AGENT_WORLD_SUBJECT, text: "" });
  const openButton = makeDom(document).action("arrow-up-right", "", config.openWorld ?? config.tab);
  openButton.addEventListener("click", open, { signal: context.signal });
  element.append(openButton);
  if (config.savedDuties) element.append(Object.assign(document.createElement("p"), { className: "bfw-hint", textContent: config.savedDuties }));
  context.panels.add({ id: "world", title: config.tab, element }, { primary });
  if (primary) open();

  // The ONE host assembly the web tab uses too (`createManifestWorkforceRuntime`): the Builderforce engine over this page's services.
  const runtime = createManifestWorkforceRuntime({
    services: () =>
      workforceHostServices({
        manifest: context.manifest,
        environment: context.environment,
        runtime: context.runtime,
        application: context.application,
        shield: context.shield,
        environmentPort: (agent) => context.environmentPort(agent),
        durable: context.state.checkpoints === "durable",
        relay: context.hostRelay,
        // Live sources (Hacker News) are fetched by the host, never the page (its CSP blocks them): none ⇒ `unavailable`.
        fetchSource: relayFetchSource(context.hostRelay),
        // Signed in (the host supplied a platform call): each agent's memory is the platform's `agent_memory`; else the host store's.
        memory: relayAgentMemory(context.hostRelay),
        // The LINKED project qualifies it; unlinked, there is none and the engine says the agents' memory stays on this device.
        ...(config.projectId ? { memoryScope: config.projectId } : {}),
        report: (kind, subject, text) => context.report({ kind, subject, text }),
      }),
  });
  // A budget edit in the manifest applies live; one that lands while the workforce is still starting is held, then applied
  // (the follower attaches itself to the workforce the runtime starts).
  const follower = bindManifestFollower(runtime, (error) =>
    context.report({ kind: "error", subject: "agents", text: formatLabel(config.budgetFailed, { message: error instanceof Error ? error.message : String(error) }) }),
  );
  const unsubscribeManifest = () => {
    offManifest();
    follower.dispose();
  };
  const offManifest = context.onManifestChange((next) => {
    if (context.signal.aborted) return;
    follower.deliver(next);
  });
  // The `workforce` capability: activation launches it behind the grant gate (AVR-16: nothing starts until a person
  // accepts what it asks for); `autostart` kicks it off after the Accept, never before; deactivation stops it.
  let lifecycle;
  try {
    lifecycle = await loadCapabilities(browserCapabilityRegistry([createWorkforceCapability(runtime, { kickoff: config.autostart === true, stopReason: "The launch page closed." })]), ["workforce"]);
    await lifecycle.activate();
  } catch (error) {
    unsubscribeManifest();
    context.report({ kind: "error", subject: "agents", text: formatLabel(config.failed, { message: error instanceof Error ? error.message : String(error) }) });
    throw error;
  }
  const session = runtime.current();
  if (!session) {
    unsubscribeManifest();
    context.report({ kind: "error", subject: "agents", text: config.noModel });
    element.append(Object.assign(document.createElement("p"), { className: "bfw-notice bfw-notice-warn", textContent: config.noModel }));
    return;
  }
  // The manifest's agent cron triggers assign their agent work while this page holds the schedule lock.
  const unbind = bindWorkforceSchedule(runtime, context.schedule);

  const { org, workforce, grants } = session;
  const reader = launcherApprovalReader(context, config.approvalApplicationId, (id, approved) => workforce.resolveApproval(id, approved));
  const active = lifecycle;
  // ONE way down: the abort listener, an abort that landed during start, and a failure while mounting all use it.
  const mounted: { store?: ReturnType<typeof createWorldStore>; controls?: { destroy(): void }; unreport?: () => void } = {};
  const closeDown = () => {
    unsubscribeManifest();
    reader.stop();
    unbind();
    void active.deactivate().finally(() => {
      mounted.controls?.destroy();
      mounted.unreport?.();
      mounted.store?.close();
    });
  };
  // An abort during start never reached a listener (it was added after): stop what just started.
  if (context.signal.aborted) {
    closeDown();
    return;
  }
  try {
    // Scoped to THIS workforce and launch: an event stamped with another workforce or session changes nothing.
    mounted.store = createWorldStore(workforce.events, org, workforce.scope);
    // The host's Agent World hub gets the same events in Protocol v1 (the one mapper), through the launch's report channel (`worldReport.ts`).
    mounted.unreport = workforce.events.subscribe((event) => {
      const bodies = mapWorkforceEvent(event).map(body => body.type === "agent.waiting" || body.type === "agent.approved"
        ? { ...body, askId: reader.key(body.askId) } : body);
      if (bodies.length > 0) context.report({ kind: "diagnostics", subject: AGENT_WORLD_REPORT_SUBJECT, text: JSON.stringify(bodies) });
      if (event.type === "approval.requested") reader.wait(event.approvalId);
      if (event.type === "approval.resolved") reader.done(event.approvalId);
    });
    mounted.controls = mountWorkforceControls(element, {
      store: mounted.store,
      labels: config.labels,
      // The editor's language: numbers, money and times are written the way the person reads them.
      ...(config.locale ? { locale: config.locale } : {}),
      ...(grants ? { grantReview: grants } : {}),
      actions: {
        approve: (id, approved) => void workforce.resolveApproval(id, approved),
        assign: (agentId, task) => workforce.assign(agentId, task, "person"),
        kickoff: () => void workforce.kickoff(),
      },
    });
  } catch (error) {
    closeDown();
    context.report({ kind: "error", subject: "agents", text: formatLabel(config.failed, { message: error instanceof Error ? error.message : String(error) }) });
    throw error;
  }
  context.signal.addEventListener("abort", closeDown);
}
