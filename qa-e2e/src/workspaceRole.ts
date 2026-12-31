/** What the signed-in workspace's role lets the suite do, and what CI logs about it (ids and roles only). */

import { hasMinRole, TenantRole } from '../../packages/tenant-role/src/index.js';

export interface WorkspaceMembership {
  id: number;
  role?: string;
}

/** The API's rule for a boards-only sync push (`mayBindSyncDestination`); below it the push answers 403 `destination_bind_forbidden`. */
export function canPushCanvasSync(role: string | null | undefined): boolean {
  return hasMinRole(role, TenantRole.CONTRIBUTOR);
}

/** CI logs name the account and workspace. Every Playwright worker signs in again, so only the process that started the run says so. */
export function announcesSignIn(env: Readonly<Record<string, string | undefined>>): boolean {
  return env.GITHUB_ACTIONS === 'true' && env.TEST_WORKER_INDEX === undefined;
}

const listed = ({ id, role }: WorkspaceMembership): string => `#${id} (${role ?? 'unknown role'})`;

/** The selected workspace, and a warning naming the usable ones when its role cannot push canvas sync. Never a name or email. */
export function describeWorkspaceRole(
  selected: WorkspaceMembership,
  all: readonly WorkspaceMembership[],
): { info: string; warning?: string } {
  const info = `Using workspace ${listed(selected)}`;
  if (canPushCanvasSync(selected.role)) return { info };
  const usable = all.filter((workspace) => canPushCanvasSync(workspace.role)).map(listed);
  const fix = usable.length > 0
    ? `Set the repository variable BF_QA_TENANT_ID to one of this account's workspaces with that access: ${usable.join(', ')}.`
    : 'This account has no workspace with that access. Grant it one, then set the repository variable BF_QA_TENANT_ID to its id.';
  return {
    info,
    warning: `Canvas sync pushes need Contributor or higher, so workspace ${listed(selected)} will refuse them with 403 destination_bind_forbidden. ${fix}`,
  };
}
