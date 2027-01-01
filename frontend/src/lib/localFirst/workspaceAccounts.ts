/**
 * WHO HAS WORKED WHERE on this device. A board's destination names its workspace and not the account, so this is how
 * the device knows that two workspaces are both one person's.
 */
import { readLocalJson, writeLocalJson } from '@/lib/storage';

const KEY = 'builderforce:local-first:workspace-accounts';

const read = (): Record<string, string[]> => readLocalJson<Record<string, string[]>>(KEY) ?? {};

export function rememberWorkspaceAccount(tenantId: string, userId: string): void {
  const all = read();
  const held = all[userId] ?? [];
  if (!held.includes(tenantId)) writeLocalJson(KEY, { ...all, [userId]: [...held, tenantId] });
}

export function accountHasWorkspaces(userId: string, tenantIds: readonly string[]): boolean {
  const held = new Set(read()[userId] ?? []);
  return tenantIds.every((id) => held.has(id));
}
