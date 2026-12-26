import type { BuilderForceAgentsConfig } from "@seanhogg/builderforce-agents/plugin-sdk";
import {
  createAccountConfigHelpers,
  createAccountListHelpers,
  normalizeAccountId,
} from "@seanhogg/builderforce-agents/plugin-sdk/account-id";
import { resolveZaloToken } from "./token.js";
import type { ResolvedZaloAccount, ZaloAccountConfig, ZaloConfig } from "./types.js";

export type { ResolvedZaloAccount };

const { listAccountIds, resolveDefaultAccountId } = createAccountListHelpers("zalo", {
  useDefaultAccountSetting: true,
});
export const listZaloAccountIds = listAccountIds;
export const resolveDefaultZaloAccountId = resolveDefaultAccountId;

const { mergeAccountConfig } = createAccountConfigHelpers<ZaloAccountConfig>("zalo", {
  omitBaseKeys: ["defaultAccount"],
});

export function resolveZaloAccount(params: {
  cfg: BuilderForceAgentsConfig;
  accountId?: string | null;
}): ResolvedZaloAccount {
  const accountId = normalizeAccountId(params.accountId);
  const baseEnabled = (params.cfg.channels?.zalo as ZaloConfig | undefined)?.enabled !== false;
  const merged = mergeAccountConfig(params.cfg, accountId);
  const accountEnabled = merged.enabled !== false;
  const enabled = baseEnabled && accountEnabled;
  const tokenResolution = resolveZaloToken(
    params.cfg.channels?.zalo as ZaloConfig | undefined,
    accountId,
  );

  return {
    accountId,
    name: merged.name?.trim() || undefined,
    enabled,
    token: tokenResolution.token,
    tokenSource: tokenResolution.source,
    config: merged,
  };
}

export function listEnabledZaloAccounts(cfg: BuilderForceAgentsConfig): ResolvedZaloAccount[] {
  return listZaloAccountIds(cfg)
    .map((accountId) => resolveZaloAccount({ cfg, accountId }))
    .filter((account) => account.enabled);
}
