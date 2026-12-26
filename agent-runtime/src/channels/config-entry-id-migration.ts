import { normalizeAccountId } from "../routing/session-key.js";

export type ConfigEntryIdMigrationResult = {
  migrated: boolean;
  skippedExisting: boolean;
  scopes: Array<"account" | "global">;
};

/** Entries of the account whose id matches exactly, else case-insensitively. */
function resolveAccountEntries<TAccount, TEntry>(params: {
  accounts: Record<string, TAccount> | undefined;
  accountId?: string | null;
  entriesOf: (account: TAccount | undefined) => Record<string, TEntry> | undefined;
}): Record<string, TEntry> | undefined {
  const { accounts, accountId, entriesOf } = params;
  if (!accountId || !accounts || typeof accounts !== "object") {
    return undefined;
  }
  const normalized = normalizeAccountId(accountId);
  const exact = entriesOf(accounts[normalized]);
  if (exact) {
    return exact;
  }
  const matchKey = Object.keys(accounts).find(
    (key) => key.toLowerCase() === normalized.toLowerCase(),
  );
  return matchKey ? entriesOf(accounts[matchKey]) : undefined;
}

/**
 * Moves the config entry keyed `oldId` to `newId`, in place, after a platform re-issued a chat's id.
 * Covers both the account's entries and the channel-wide ones; an entry already at `newId` is kept.
 */
export function migrateConfigEntryId<TAccount, TEntry>(params: {
  accounts: Record<string, TAccount> | undefined;
  accountId?: string | null;
  entriesOf: (account: TAccount | undefined) => Record<string, TEntry> | undefined;
  globalEntries: Record<string, TEntry> | undefined;
  oldId: string;
  newId: string;
}): ConfigEntryIdMigrationResult {
  const { oldId, newId } = params;
  const result: ConfigEntryIdMigrationResult = {
    migrated: false,
    skippedExisting: false,
    scopes: [],
  };
  const targets = [
    { scope: "account" as const, entries: resolveAccountEntries(params) },
    { scope: "global" as const, entries: params.globalEntries },
  ];

  for (const { scope, entries } of targets) {
    if (!entries || oldId === newId || !Object.hasOwn(entries, oldId)) {
      continue;
    }
    if (Object.hasOwn(entries, newId)) {
      result.skippedExisting = true;
      continue;
    }
    entries[newId] = entries[oldId];
    delete entries[oldId];
    result.migrated = true;
    result.scopes.push(scope);
  }

  return result;
}
