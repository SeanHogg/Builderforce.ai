import {
  migrateConfigEntryId,
  type ConfigEntryIdMigrationResult,
} from "../channels/config-entry-id-migration.js";
import type { BuilderForceAgentsConfig } from "../config/config.js";

export function migrateSlackChannelConfig(params: {
  cfg: BuilderForceAgentsConfig;
  accountId?: string | null;
  oldChannelId: string;
  newChannelId: string;
}): ConfigEntryIdMigrationResult {
  const slack = params.cfg.channels?.slack;
  return migrateConfigEntryId({
    accounts: slack?.accounts,
    accountId: params.accountId,
    entriesOf: (account) => account?.channels,
    globalEntries: slack?.channels,
    oldId: params.oldChannelId,
    newId: params.newChannelId,
  });
}
