import type { BuilderForceAgentsConfig } from "@seanhogg/builderforce-agents/plugin-sdk";
import {
  createAccountConfigHelpers,
  createAccountListHelpers,
  normalizeAccountId,
} from "@seanhogg/builderforce-agents/plugin-sdk/account-id";
import { normalizeBlueBubblesServerUrl, type BlueBubblesAccountConfig } from "./types.js";

export type ResolvedBlueBubblesAccount = {
  accountId: string;
  enabled: boolean;
  name?: string;
  config: BlueBubblesAccountConfig;
  configured: boolean;
  baseUrl?: string;
};

const { listAccountIds, resolveDefaultAccountId } = createAccountListHelpers("bluebubbles");
export const listBlueBubblesAccountIds = listAccountIds;
export const resolveDefaultBlueBubblesAccountId = resolveDefaultAccountId;

const { resolveAccountConfig, mergeAccountConfig } =
  createAccountConfigHelpers<BlueBubblesAccountConfig>("bluebubbles");

function mergeBlueBubblesAccountConfig(
  cfg: BuilderForceAgentsConfig,
  accountId: string,
): BlueBubblesAccountConfig {
  const base = cfg.channels?.bluebubbles as BlueBubblesAccountConfig | undefined;
  const chunkMode =
    resolveAccountConfig(cfg, accountId)?.chunkMode ?? base?.chunkMode ?? "length";
  return { ...mergeAccountConfig(cfg, accountId), chunkMode };
}

export function resolveBlueBubblesAccount(params: {
  cfg: BuilderForceAgentsConfig;
  accountId?: string | null;
}): ResolvedBlueBubblesAccount {
  const accountId = normalizeAccountId(params.accountId);
  const baseEnabled = params.cfg.channels?.bluebubbles?.enabled;
  const merged = mergeBlueBubblesAccountConfig(params.cfg, accountId);
  const accountEnabled = merged.enabled !== false;
  const serverUrl = merged.serverUrl?.trim();
  const password = merged.password?.trim();
  const configured = Boolean(serverUrl && password);
  const baseUrl = serverUrl ? normalizeBlueBubblesServerUrl(serverUrl) : undefined;
  return {
    accountId,
    enabled: baseEnabled !== false && accountEnabled,
    name: merged.name?.trim() || undefined,
    config: merged,
    configured,
    baseUrl,
  };
}

export function listEnabledBlueBubblesAccounts(cfg: BuilderForceAgentsConfig): ResolvedBlueBubblesAccount[] {
  return listBlueBubblesAccountIds(cfg)
    .map((accountId) => resolveBlueBubblesAccount({ cfg, accountId }))
    .filter((account) => account.enabled);
}
