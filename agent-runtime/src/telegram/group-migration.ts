import {
  migrateConfigEntryId,
  type ConfigEntryIdMigrationResult,
} from "../channels/config-entry-id-migration.js";
import type { BuilderForceAgentsConfig } from "../config/config.js";

export function migrateTelegramGroupConfig(params: {
  cfg: BuilderForceAgentsConfig;
  accountId?: string | null;
  oldChatId: string;
  newChatId: string;
}): ConfigEntryIdMigrationResult {
  const telegram = params.cfg.channels?.telegram;
  return migrateConfigEntryId({
    accounts: telegram?.accounts,
    accountId: params.accountId,
    entriesOf: (account) => account?.groups,
    globalEntries: telegram?.groups,
    oldId: params.oldChatId,
    newId: params.newChatId,
  });
}
