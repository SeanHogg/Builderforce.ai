import type { BuilderForceAgentsConfig } from "@seanhogg/builderforce-agents/plugin-sdk";
import { resolveFeishuAccount } from "./accounts.js";
import { createFeishuClient } from "./client.js";
import { normalizeFeishuTarget } from "./targets.js";

type DirectoryKind = "user" | "group";

type DirectoryEntry<K extends DirectoryKind> = {
  kind: K;
  id: string;
  name?: string;
};

export type FeishuDirectoryPeer = DirectoryEntry<"user">;

export type FeishuDirectoryGroup = DirectoryEntry<"group">;

type DirectoryParams = {
  cfg: BuilderForceAgentsConfig;
  query?: string;
  limit?: number;
  accountId?: string;
};

const normalizeQuery = (query?: string): string => query?.trim().toLowerCase() || "";

/**
 * Turns configured ids into entries: trimmed, unique, filtered by the query and limited.
 * "*" is the allow-all wildcard, not an id, so it is never listed.
 */
function toConfiguredEntries<K extends DirectoryKind>(
  kind: K,
  params: DirectoryParams,
  configured: Array<string | number>,
  normalizeId: (id: string) => string = (id) => id,
): DirectoryEntry<K>[] {
  const q = normalizeQuery(params.query);
  const ids = new Set(
    configured.map((entry) => String(entry).trim()).filter((id) => id && id !== "*"),
  );
  return Array.from(ids)
    .map(normalizeId)
    .filter((id) => (q ? id.toLowerCase().includes(q) : true))
    .slice(0, params.limit && params.limit > 0 ? params.limit : undefined)
    .map((id) => ({ kind, id }));
}

export async function listFeishuDirectoryPeers(
  params: DirectoryParams,
): Promise<FeishuDirectoryPeer[]> {
  const feishuCfg = resolveFeishuAccount({ cfg: params.cfg, accountId: params.accountId }).config;
  return toConfiguredEntries(
    "user",
    params,
    [...(feishuCfg?.allowFrom ?? []), ...Object.keys(feishuCfg?.dms ?? {})],
    (raw) => normalizeFeishuTarget(raw) ?? raw,
  );
}

export async function listFeishuDirectoryGroups(
  params: DirectoryParams,
): Promise<FeishuDirectoryGroup[]> {
  const feishuCfg = resolveFeishuAccount({ cfg: params.cfg, accountId: params.accountId }).config;
  return toConfiguredEntries("group", params, [
    ...Object.keys(feishuCfg?.groups ?? {}),
    ...(feishuCfg?.groupAllowFrom ?? []),
  ]);
}

type LiveSource<K extends DirectoryKind> = {
  maxPageSize: number;
  fetchPage: (
    client: ReturnType<typeof createFeishuClient>,
    pageSize: number,
  ) => Promise<{ code?: number; items?: Array<{ id?: string; name?: string }> }>;
  listConfigured: (params: DirectoryParams) => Promise<DirectoryEntry<K>[]>;
};

/** The Feishu endpoint, page cap and configured fallback for each kind of entry. */
const LIVE_SOURCES: { [K in DirectoryKind]: LiveSource<K> } = {
  user: {
    maxPageSize: 50,
    fetchPage: async (client, pageSize) => {
      const { code, data } = await client.contact.user.list({ params: { page_size: pageSize } });
      return { code, items: data?.items?.map((user) => ({ id: user.open_id, name: user.name })) };
    },
    listConfigured: listFeishuDirectoryPeers,
  },
  group: {
    maxPageSize: 100,
    fetchPage: async (client, pageSize) => {
      const { code, data } = await client.im.chat.list({ params: { page_size: pageSize } });
      return { code, items: data?.items?.map((chat) => ({ id: chat.chat_id, name: chat.name })) };
    },
    listConfigured: listFeishuDirectoryGroups,
  },
};

/**
 * Lists entries from the Feishu API, filtered by the query and limited (default 50).
 * Uses the configured entries when the account is not configured or the API call throws.
 */
export async function listFeishuDirectoryLive<K extends DirectoryKind>(
  kind: K,
  params: DirectoryParams,
): Promise<DirectoryEntry<K>[]> {
  const source: LiveSource<K> = LIVE_SOURCES[kind];
  const account = resolveFeishuAccount({ cfg: params.cfg, accountId: params.accountId });
  if (!account.configured) {
    return source.listConfigured(params);
  }

  try {
    const client = createFeishuClient(account);
    const entries: DirectoryEntry<K>[] = [];
    const limit = params.limit ?? 50;
    const q = normalizeQuery(params.query);

    const page = await source.fetchPage(client, Math.min(limit, source.maxPageSize));
    if (page.code !== 0) {
      return entries;
    }

    for (const item of page.items ?? []) {
      const { id } = item;
      const name = item.name || "";
      if (id && (!q || id.toLowerCase().includes(q) || name.toLowerCase().includes(q))) {
        entries.push({ kind, id, name: name || undefined });
      }
      if (entries.length >= limit) {
        break;
      }
    }

    return entries;
  } catch {
    return source.listConfigured(params);
  }
}
