import { listChannelPluginCatalogEntries } from "../channels/plugins/catalog.js";
import { listChannelPlugins } from "../channels/plugins/index.js";
import { CHAT_CHANNEL_ORDER } from "../channels/registry.js";
import { isTruthyEnvValue } from "../infra/env.js";
import { uniqueStringEntries } from "../shared/unique-string-entries.js";
import { ensurePluginRegistryLoaded } from "./plugin-registry.js";

export function resolveCliChannelOptions(): string[] {
  const ids: string[] = [
    ...CHAT_CHANNEL_ORDER,
    ...listChannelPluginCatalogEntries().map((entry) => entry.id),
  ];
  if (isTruthyEnvValue(process.env.BUILDERFORCE_AGENTS_EAGER_CHANNEL_OPTIONS)) {
    ensurePluginRegistryLoaded();
    ids.push(...listChannelPlugins().map((plugin) => plugin.id));
  }
  return uniqueStringEntries(ids);
}

export function formatCliChannelOptions(extra: string[] = []): string {
  return [...extra, ...resolveCliChannelOptions()].join("|");
}
