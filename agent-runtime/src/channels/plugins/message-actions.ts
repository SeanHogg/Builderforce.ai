import type { AgentToolResult } from "../../builderforce/model/agent-types.js";
import type { BuilderForceAgentsConfig } from "../../config/config.js";
import { getChannelPlugin, listChannelPlugins } from "./index.js";
import type { ChannelMessageActionContext, ChannelMessageActionName } from "./types.js";

export function listChannelMessageActions(cfg: BuilderForceAgentsConfig): ChannelMessageActionName[] {
  const actions = new Set<ChannelMessageActionName>(["send", "broadcast"]);
  for (const plugin of listChannelPlugins()) {
    const list = plugin.actions?.listActions?.({ cfg });
    if (!list) {
      continue;
    }
    for (const action of list) {
      actions.add(action);
    }
  }
  return Array.from(actions);
}

type MessageFeature = "supportsButtons" | "supportsCards";
type ChannelFeatureParams = { cfg: BuilderForceAgentsConfig; channel?: string };

function someChannelSupports(feature: MessageFeature, cfg: BuilderForceAgentsConfig): boolean {
  return listChannelPlugins().some((plugin) => Boolean(plugin.actions?.[feature]?.({ cfg })));
}

function channelSupports(feature: MessageFeature, params: ChannelFeatureParams): boolean {
  if (!params.channel) {
    return false;
  }
  const plugin = getChannelPlugin(params.channel as Parameters<typeof getChannelPlugin>[0]);
  return plugin?.actions?.[feature]?.({ cfg: params.cfg }) === true;
}

export function supportsChannelMessageButtons(cfg: BuilderForceAgentsConfig): boolean {
  return someChannelSupports("supportsButtons", cfg);
}

export function supportsChannelMessageButtonsForChannel(params: ChannelFeatureParams): boolean {
  return channelSupports("supportsButtons", params);
}

export function supportsChannelMessageCards(cfg: BuilderForceAgentsConfig): boolean {
  return someChannelSupports("supportsCards", cfg);
}

export function supportsChannelMessageCardsForChannel(params: ChannelFeatureParams): boolean {
  return channelSupports("supportsCards", params);
}

export async function dispatchChannelMessageAction(
  ctx: ChannelMessageActionContext,
): Promise<AgentToolResult<unknown> | null> {
  const plugin = getChannelPlugin(ctx.channel);
  if (!plugin?.actions?.handleAction) {
    return null;
  }
  if (plugin.actions.supportsAction && !plugin.actions.supportsAction({ action: ctx.action })) {
    return null;
  }
  return await plugin.actions.handleAction(ctx);
}
