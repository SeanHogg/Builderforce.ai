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
 *  - state: checkpoints in IndexedDB when the environment's state policy keeps them (`checkpointStore.ts`);
 *  - governance: the workforce's autonomy gates; a gate that blocks reaches the Shield as well as the world.
 * Its words are the host's (`config.labels`, from the editor's l10n bundles).
 */
import type { LauncherPluginContext } from "@seanhogg/builderforce-webcontainers/launcher/server";
import { createRelayModelTransport, type EnvironmentToolPort } from "@builderforce/agent-env";
import { createWorkforce, declaresAgents, readWorkforce, worldIsPrimary, type WorkforceAgent } from "@builderforce/agent-workforce";
import { createWorldStore, formatLabel, mountAgentWorld, type DeepPartial, type WorldLabels } from "@builderforce/agent-world";
import { checkpointKey, checkpointStore } from "./checkpointStore";

/** What the extension hands the plugin (`agentsPluginConfig.ts`). JSON only: it travels in `launch.json`. */
export interface AgentsPluginConfig {
  /** The panel's tab. */
  tab: string;
  /** `{message}`: the workforce could not start. */
  failed: string;
  /** The manifest has agents but no `ai` resource, or the launch has no model relay. */
  noModel: string;
  /** Start the workforce on its objectives as soon as it is provisioned. Default: a person presses start. */
  autostart?: boolean;
  labels: DeepPartial<WorldLabels>;
}

interface AiResourceRef {
  resourceId: string;
  models?: string[];
}

/** The manifest's first `ai` resource: the model relay's target. */
export function aiResourceOf(manifest: { resources?: Record<string, unknown> }): AiResourceRef | undefined {
  for (const [resourceId, spec] of Object.entries(manifest.resources ?? {})) {
    if (!spec || typeof spec !== "object" || (spec as { type?: unknown }).type !== "ai") continue;
    const models = (spec as { models?: unknown }).models;
    return { resourceId, ...(Array.isArray(models) && models.length > 0 ? { models: models.filter((model): model is string => typeof model === "string") } : {}) };
  }
  return undefined;
}

/** POST a chat-completions body through the relay and parse the whole answer. */
async function relayJson(relay: NonNullable<LauncherPluginContext["hostRelay"]>, ai: AiResourceRef, body: Record<string, unknown>): Promise<unknown> {
  const chunks: Uint8Array[] = [];
  for await (const chunk of relay.forwardAi({ resourceId: ai.resourceId, ...(ai.models ? { models: ai.models } : {}), body: new TextEncoder().encode(JSON.stringify(body)), stream: false })) chunks.push(chunk);
  const text = new TextDecoder().decode(chunks.length === 1 ? chunks[0] : new Uint8Array(chunks.flatMap((chunk) => [...chunk])));
  return JSON.parse(text);
}

/** An agent's brief from the project, when it names one; unreadable is absent, never a failed launch. */
function briefOf(context: LauncherPluginContext, agent: WorkforceAgent): string | undefined {
  if (!agent.instructions) return undefined;
  try {
    return context.runtime.fs.readText(`/${agent.instructions.replace(/^\/+/, "")}`) ?? undefined;
  } catch {
    return undefined;
  }
}

export async function activate(context: LauncherPluginContext): Promise<void> {
  const config = context.config as AgentsPluginConfig;
  if (!declaresAgents(context.manifest)) return;
  const org = readWorkforce(context.manifest);
  const element = document.createElement("div");
  element.className = "bf-agents-panel";
  context.panels.add({ id: "world", title: config.tab, element }, { primary: worldIsPrimary(org, context.hasPreview) });

  const ai = aiResourceOf(context.manifest as { resources?: Record<string, unknown> });
  const relay = context.hostRelay;
  if (!ai || !relay) {
    context.report({ kind: "error", subject: "agents", text: config.noModel });
    element.append(Object.assign(document.createElement("p"), { className: "bfw-notice bfw-notice-warn", textContent: config.noModel }));
    return;
  }

  const application = context.application.applicationId;
  const workforce = createWorkforce({
    org,
    model: createRelayModelTransport({ complete: (body) => relayJson(relay, ai, body) }),
    environment: (agent) => context.environmentPort({ id: agent.id, tools: agent.tools }) as unknown as EnvironmentToolPort,
    instructions: (agent) => briefOf(context, agent),
    store: checkpointStore({
      durable: context.state.checkpoints === "durable",
      key: checkpointKey(org.name, context.environment),
      onError: (message) => context.report({ kind: "diagnostics", subject: "agents", text: message }),
    }),
    correlation: { environmentId: context.environment, runtimeId: application },
  });

  // A gate that blocked a call is policy telemetry: the Shield hears it beside the environment's own refusals.
  workforce.events.subscribe((event) => {
    if (event.type === "run.event" && event.kind === "policy.blocked") context.shield.report("agent.tool_not_allowed", undefined, { agentId: event.agentId, ...(event.tool ? { tool: event.tool } : {}), ...(event.gateId ? { gateId: event.gateId } : {}) });
    if (event.type === "run.settled" && event.outcome === "failed") context.report({ kind: "error", subject: `agent:${event.agentId}`, text: event.error ?? "failed" });
  });

  try {
    // First: a checkpoint puts its history back in place, so the world below is drawn from it.
    await workforce.start();
  } catch (error) {
    context.report({ kind: "error", subject: "agents", text: formatLabel(config.failed, { message: error instanceof Error ? error.message : String(error) }) });
    throw error;
  }

  const world = mountAgentWorld(element, {
    store: createWorldStore(workforce.events, org),
    labels: config.labels,
    actions: {
      approve: (id, approved) => void workforce.resolveApproval(id, approved),
      assign: (agentId, task) => void workforce.assign(agentId, task, "person"),
      kickoff: () => void workforce.kickoff(),
    },
  });
  context.signal.addEventListener("abort", () => {
    void workforce.stop("The launch page closed.").finally(() => world.destroy());
  });
  if (config.autostart && workforce.assignments().length === 0) workforce.kickoff();
}
