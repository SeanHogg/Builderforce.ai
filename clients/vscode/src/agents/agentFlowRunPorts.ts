/**
 * The editor's BINDINGS of Agent Flow's ports (`AgentFlowPorts`, `@seanhogg/builderforce-brain-embedded`). The run, its directive, its
 * spawn rules and the viewer-tier logic are shared code (`agentFlowRuntime/`), the same the web runs; this file only reads the machine:
 *
 *  - roster       the installed ACP agents (`localAgentServices`);
 *  - viewerTier   the gateway's model surface (`getModels`), kept through a failed read by the shared reader;
 *  - byoIds       the models the viewer's connected accounts serve (`getModels`);
 *  - flowSettings the application-scope `builderforce.agentFlow` setting (`agentFlowSettings.ts`, `agentFlowConfigWatch.ts`);
 *  - handOff      `childRunSpawner` (bound where the spawn tool is built, `subagent/subagentTool.ts`).
 */
import * as vscode from "vscode";
import {
  buildModelItems,
  byoModelIds,
  createViewerTierReader,
  readAgentFlowRun,
  withAgentFlowDirective,
  type AgentFlowPorts,
  type AgentFlowRun,
  type LocalAgentOption,
  type ViewerTier,
} from "@seanhogg/builderforce-brain-embedded";
import { modelChoiceLabels } from "../models/modelChoiceLabels";
import { getModels, SECRET_KEY } from "../gateway/gateway";
import { hostLog } from "../host/hostLog";
import { messageOf } from "../shared/messageOf";
import { START_READ_BUDGET_MS } from "../shared/degradedRead";
import { NO_RUN_HOOKS, type RunDirectives } from "../hooks/runHooks";
import { readAgentFlow } from "./agentFlowSettings";
import { watchAgentFlowSetting } from "./agentFlowConfigWatch";
import { localAgentServices } from "./localAgentServices";

/**
 * Signed out, free or paid. Paid status comes from the gateway's model surface (the catalogue the host already holds while it is fresh);
 * a read that fails or is slow keeps the last tier read for this sign-in rather than treating a paid person as free.
 */
export const readViewerTier: (secrets: vscode.SecretStorage) => Promise<ViewerTier> = createViewerTierReader<vscode.SecretStorage>({
  apiKey: (secrets) => Promise.resolve(secrets.get(SECRET_KEY)),
  isPaid: async (secrets) => (await getModels(secrets, false, START_READ_BUDGET_MS)).identity.product === "pro",
  log: hostLog,
  describe: messageOf,
});

/**
 * The model ids the viewer's own connected accounts serve - the SAME set the Agents tab plans with (`useAgentsModel`: the rows
 * `buildModelItems` files under byo, through `byoModelIds`), so a Free viewer's pin on one of them is honoured at run time too.
 * A failed read is reported and answers an empty set (the pin then falls back to auto, as it does for any model the account cannot use).
 */
export async function readByoModelIds(secrets: vscode.SecretStorage): Promise<ReadonlySet<string>> {
  try {
    const choices = await getModels(secrets, false, START_READ_BUDGET_MS);
    const items = buildModelItems({ byo: choices.byo.models.map((model) => ({ id: model.id, vendor: model.vendor })), free: [], plan: [], paid: [] }, modelChoiceLabels());
    return byoModelIds(items);
  } catch (error) {
    hostLog(`[agent flow] the connected-account models could not be read; a pin on one of them runs on auto (${messageOf(error)}).`);
    return new Set();
  }
}

/** The editor's ports for one run. */
export function agentFlowPorts(ctx: vscode.ExtensionContext): AgentFlowPorts {
  return {
    roster: { list: () => localAgentServices(ctx).registry.list() as Promise<readonly LocalAgentOption[]> },
    viewerTier: { read: () => readViewerTier(ctx.secrets) },
    byoIds: { read: () => readByoModelIds(ctx.secrets) },
    flowSettings: { read: readAgentFlow, watch: (onChange) => watchAgentFlowSetting(onChange) },
    report: (what, error) => hostLog(`[agent flow] ${what} (${messageOf(error)}).`),
  };
}

/** This run's Agent Flow, read now. */
export function agentFlowRunFor(ctx: vscode.ExtensionContext): Promise<AgentFlowRun> {
  return readAgentFlowRun(agentFlowPorts(ctx));
}

const toldSameModel = new Set<string>();

/** Tell the person, once per model, that a reviewer pinned to the executor's model is not a second opinion (their choice stands). */
export function notifySameModelReview(model: string): void {
  if (toldSameModel.has(model)) return;
  toldSameModel.add(model);
  void vscode.window.showWarningMessage(vscode.l10n.t("The reviewer runs on the same model that made the change ({0}), so this review is not a second opinion.", model));
}

/** The catalog options that wire delegation to the person's Agent Flow: the agents it may name, and the plan that limits and models them. */
export function agentFlowToolOptions(ctx: vscode.ExtensionContext) {
  return {
    localAgents: () => localAgentServices(ctx).registry.list(),
    agentFlow: () => agentFlowRunFor(ctx),
  };
}

/** The run's directives with the Agent Flow text attached for a top-level Work run; a failed read leaves them as they were (reported). */
export async function directivesWithAgentFlow(
  ctx: vscode.ExtensionContext,
  base: Promise<RunDirectives | undefined>,
  scope: "run" | "subagent",
  chatMode: string | undefined,
): Promise<RunDirectives | undefined> {
  const directives = await base;
  if (scope !== "run") return directives;
  try {
    return withAgentFlowDirective(directives, await agentFlowRunFor(ctx), scope, chatMode, { rules: "", hooks: NO_RUN_HOOKS });
  } catch (error) {
    hostLog(`[agent flow] roles not named in this run (${messageOf(error)}).`);
    return directives;
  }
}
