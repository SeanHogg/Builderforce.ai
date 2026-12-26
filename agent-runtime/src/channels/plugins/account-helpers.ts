import { DEFAULT_ACCOUNT_ID, normalizeAccountId } from "../../routing/session-key.js";

/** Any config with a `channels` section; extensions pass their own narrowed config types. */
export type ChannelsHostConfig = { channels?: object };

function readChannelSection(
  cfg: ChannelsHostConfig,
  channelKey: string,
): Record<string, unknown> | undefined {
  return (cfg.channels as Record<string, Record<string, unknown> | undefined> | undefined)?.[
    channelKey
  ];
}

function readChannelAccounts(
  cfg: ChannelsHostConfig,
  channelKey: string,
): Record<string, unknown> | undefined {
  const accounts = readChannelSection(cfg, channelKey)?.accounts;
  return accounts && typeof accounts === "object" && !Array.isArray(accounts)
    ? (accounts as Record<string, unknown>)
    : undefined;
}

/** Sorted account ids, or just the default account when none are configured. */
export function sortAccountIdsOrDefault(ids: readonly string[]): string[] {
  if (ids.length === 0) {
    return [DEFAULT_ACCOUNT_ID];
  }
  return ids.toSorted((a, b) => a.localeCompare(b));
}

/** The default account when it is listed, otherwise the first listed account. */
export function pickDefaultAccountId(ids: readonly string[]): string {
  if (ids.includes(DEFAULT_ACCOUNT_ID)) {
    return DEFAULT_ACCOUNT_ID;
  }
  return ids[0] ?? DEFAULT_ACCOUNT_ID;
}

export type AccountListOptions = {
  /** Return normalized, de-duplicated ids instead of the raw config keys. */
  normalizeIds?: boolean;
  /** Also drop keys that contain only whitespace (empty keys are always dropped). */
  skipBlankKeys?: boolean;
  /** Prefer the channel's `defaultAccount` setting when resolving the default id. */
  useDefaultAccountSetting?: boolean;
};

export function createAccountListHelpers(channelKey: string, options: AccountListOptions = {}) {
  function listConfiguredAccountIds(cfg: ChannelsHostConfig): string[] {
    const keys = Object.keys(readChannelAccounts(cfg, channelKey) ?? {}).filter((key) =>
      Boolean(options.skipBlankKeys ? key.trim() : key),
    );
    return options.normalizeIds ? [...new Set(keys.map((key) => normalizeAccountId(key)))] : keys;
  }

  function listAccountIds(cfg: ChannelsHostConfig): string[] {
    return sortAccountIdsOrDefault(listConfiguredAccountIds(cfg));
  }

  function resolveDefaultAccountId(cfg: ChannelsHostConfig): string {
    if (options.useDefaultAccountSetting) {
      const setting = readChannelSection(cfg, channelKey)?.defaultAccount as string | undefined;
      const preferred = setting?.trim();
      if (preferred) {
        return preferred;
      }
    }
    return pickDefaultAccountId(listAccountIds(cfg));
  }

  return { listConfiguredAccountIds, listAccountIds, resolveDefaultAccountId };
}

export type AccountConfigOptions = {
  /** Fall back to the first config key whose normalized form matches the account id. */
  matchNormalizedKeys?: boolean;
  /** Channel-level keys, besides `accounts`, that accounts do not inherit. */
  omitBaseKeys?: readonly string[];
};

export function createAccountConfigHelpers<TAccount extends object>(
  channelKey: string,
  options: AccountConfigOptions = {},
) {
  /** The account's own config entry, without channel-level settings. */
  function resolveAccountConfig(cfg: ChannelsHostConfig, accountId: string): TAccount | undefined {
    const accounts = readChannelAccounts(cfg, channelKey) as
      | Record<string, TAccount | undefined>
      | undefined;
    const direct = accounts?.[accountId];
    if (!accounts || direct || !options.matchNormalizedKeys) {
      return direct;
    }
    const normalized = normalizeAccountId(accountId);
    const matchKey = Object.keys(accounts).find((key) => normalizeAccountId(key) === normalized);
    return matchKey ? accounts[matchKey] : undefined;
  }

  /** Channel-level settings overridden by the account's own entry. */
  function mergeAccountConfig(cfg: ChannelsHostConfig, accountId: string): TAccount {
    const base = { ...readChannelSection(cfg, channelKey) };
    for (const key of ["accounts", ...(options.omitBaseKeys ?? [])]) {
      delete base[key];
    }
    return { ...base, ...resolveAccountConfig(cfg, accountId) } as TAccount;
  }

  return { resolveAccountConfig, mergeAccountConfig };
}
