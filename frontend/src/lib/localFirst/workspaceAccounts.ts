/**
 * WHO HAS WORKED WHERE on this device. A board's destination names its workspace and not the account, so this is how
 * the device knows that two workspaces are both one person's.
 */
import type { EntityDestination } from '@builderforce/local-first';
import { getStoredUser } from '@/lib/auth';
import { readLocalJson, writeLocalJson } from '@/lib/storage';

const KEY = 'builderforce:local-first:workspace-accounts';

const read = (): Record<string, string[]> => readLocalJson<Record<string, string[]>>(KEY) ?? {};

export function rememberWorkspaceAccount(tenantId: string, userId: string): void {
  const all = read();
  const held = all[userId] ?? [];
  if (!held.includes(tenantId)) writeLocalJson(KEY, { ...all, [userId]: [...held, tenantId] });
}

/**
 * Notes that the signed-in person works in `destination`, and hands it on. The Studio runtime reads its destination
 * through this: what is bound to a workspace is written and sent there, and reading a destination elsewhere stores nothing.
 */
export function notedDestination(destination: EntityDestination): EntityDestination {
  const user = getStoredUser();
  // Beside the destination, never in it: the account is not part of the key records are filed under.
  if (user && destination.kind === 'bound' && destination.tenantId) rememberWorkspaceAccount(destination.tenantId, String(user.id));
  return destination;
}

export function accountHasWorkspaces(userId: string, tenantIds: readonly string[]): boolean {
  const held = new Set(read()[userId] ?? []);
  return tenantIds.every((id) => held.has(id));
}
