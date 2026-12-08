/**
 * The launcher page's `agents` plugin (`createLocalLauncher({ plugins })`, `host.ts`): when the launched manifest
 * declares agents, it runs them as a workforce in the page and shows the Agent World beside the application — the
 * first view when the application has no page of its own (`capabilities.workforce.world.preview`).
 *
 * Built by esbuild into `out/bfwc/plugins/agents.js` (a browser ES module the page imports from its own origin); its
 * stylesheet is `@builderforce/agent-world`'s `WORLD_CSS`, served beside it. Everything it does goes through what the
 * page hands it:
 *  - the model: the launch's AI relay (`hostRelay.forwardAi`) to the manifest's `ai` resource, the host attaching the
 *    signed-in session — no credential is ever in the page;
 *  - the environment: the page's `env.*` tool port per agent (allowlist, idempotency, Shield);
 *  - state: checkpoints in IndexedDB when the environment's state policy keeps them;
 *  - governance: the workforce's autonomy gates; a gate that blocks reaches the Shield as well as the world.
 * The host glue (relay transport, checkpoint store, start) is `@builderforce/agent-workforce/browser`, shared with the
 * web Studio's browser run. Its words are the host's (`config.labels`, from the editor's l10n bundles).
 */
import type { LauncherPluginContext } from "@seanhogg/builderforce-webcontainers/launcher/server";
import type { EnvironmentToolPort } from "@builderforce/agent-env";
import { declaresAgents, readWorkforce, worldIsPrimary } from "@builderforce/agent-workforce";
import { relayFetchSource, startBrowserWorkforce } from "@builderforce/agent-workforce/browser";
import { createWorldStore, formatLabel, mountAgentWorld, type DeepPartial, type WorldLabels } from "@builderforce/agent-world";

/** What the extension hands the plugin (`agentsPluginConfig.ts`). JSON only: it travels in `launch.json`. */
export interface AgentsPluginConfig {
  /** The panel's tab. */
  tab: string;
  /** `{message}`: the workforce could not start. */
  failed: string;
  /** The manifest has agents but no `ai` resource, or the launch has no model relay. */
  noModel: string;
  /** Start the workforce on its objectives once the person accepts its grants. Default: a person presses start. */
  autostart?: boolean;
  /** The editor's display language (`vscode.env.language`): the world formats numbers, money and times in it. Absent: the page's. */
  locale?: string;
  labels: DeepPartial<WorldLabels>;
}

export async function activate(context: LauncherPluginContext): Promise<void> {
  const config = context.config as AgentsPluginConfig;
  if (!declaresAgents(context.manifest)) return;
  const element = document.createElement("div");
  element.className = "bf-agents-panel";
  context.panels.add({ id: "world", title: config.tab, element }, { primary: worldIsPrimary(readWorkforce(context.manifest), context.hasPreview) });

  let started;
  try {
    started = await startBrowserWorkforce({
      manifest: context.manifest as Parameters<typeof startBrowserWorkforce>[0]["manifest"],
      relay: context.hostRelay,
      // Live sources (Hacker News) are fetched by the host, never the page (its CSP blocks them): none ⇒ `unavailable`.
      fetchSource: relayFetchSource(context.hostRelay),
      environment: context.environment,
      applicationId: context.application.applicationId,
      environmentPort: (agent) => context.environmentPort({ id: agent.id, tools: agent.tools }) as unknown as EnvironmentToolPort,
      readText: (path) => context.runtime.fs.readText(path),
      durable: context.state.checkpoints === "durable",
      // AVR-16: nothing starts until a person accepts what the workforce asks for, in the world's review panel.
      awaitGrantAcceptance: true,
      report: (kind, subject, text) => context.report({ kind, subject, text }),
      // A gate that blocked a call is policy telemetry: the Shield hears it beside the environment's own refusals.
      blocked: (detail) => context.shield.report("agent.tool_not_allowed", undefined, detail),
    });
  } catch (error) {
    context.report({ kind: "error", subject: "agents", text: formatLabel(config.failed, { message: error instanceof Error ? error.message : String(error) }) });
    throw error;
  }
  if (!started.ok) {
    context.report({ kind: "error", subject: "agents", text: config.noModel });
    element.append(Object.assign(document.createElement("p"), { className: "bfw-notice bfw-notice-warn", textContent: config.noModel }));
    return;
  }

  const { org, workforce, grants } = started;
  // Scoped to THIS workforce and launch: an event stamped with another workforce or session changes nothing.
  const store = createWorldStore(workforce.events, org, workforce.scope);
  const world = mountAgentWorld(element, {
    store,
    labels: config.labels,
    // The editor's language: numbers, money and times are written the way the person reads them.
    ...(config.locale ? { locale: config.locale } : {}),
    ...(grants ? { grantReview: grants } : {}),
    actions: {
      approve: (id, approved) => void workforce.resolveApproval(id, approved),
      assign: (agentId, task) => void workforce.assign(agentId, task, "person"),
      kickoff: () => void workforce.kickoff(),
    },
  });
  context.signal.addEventListener("abort", () => {
    void workforce.stop("The launch page closed.").finally(() => {
      world.destroy();
      store.close();
    });
  });
  // `autostart` still waits for the person's Accept: the kickoff follows the gate, never precedes it.
  if (config.autostart) {
    const kickoff = (accepted: boolean) => {
      if (accepted && workforce.assignments().length === 0) workforce.kickoff();
    };
    if (grants) void grants.activated().then(kickoff);
    else kickoff(true);
  }
}
