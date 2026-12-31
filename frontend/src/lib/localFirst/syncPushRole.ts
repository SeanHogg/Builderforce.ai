/**
 * What the signed-in role may push of this device's work.
 *
 * Mirrors the server's one first-bind policy (`mayBindSyncDestination`): a developer and above pushes
 * everything, a contributor pushes boards only (`isCanvasOnlyPush` says what those are), a viewer pushes
 * nothing. A push outside that is refused with `destination_bind_forbidden` every time, so the driver
 * does not ask. The role is read from the workspace token, which is the most the server will grant (it
 * runs a request with the LOWER of the token's role and the membership's). A token that names no role
 * is left to the server.
 *
 * When the server answers a push with that refusal all the same, the membership grants less than the
 * token says: the scope steps down (everything, then boards, then nothing) for as long as that token is
 * the session's. A new token, which any change of workspace or role brings, starts from its own role.
 */
import { hasMinRole } from '@builderforce/tenant-role';
import { getStoredTenantToken } from '../auth';
import { decodeTokenClaims } from '../tokenClaims';

export type DevicePushScope = 'all' | 'boards' | 'none';

/** What may be pushed now, and how the driver says the server refused it. */
export interface DevicePushPermit {
  scope: DevicePushScope;
  /** The server refused a push at this scope: the next permit for the same token is one step lower. */
  refused(): void;
}

const LOWER: Record<DevicePushScope, DevicePushScope> = { all: 'boards', boards: 'none', none: 'none' };

/** The step down the server's answer made, and the token it was given to. */
let stepped: { token: string; scope: DevicePushScope } | undefined;

function scopeOfRole(token: string | null): DevicePushScope {
  const { role } = decodeTokenClaims(token);
  if (role === undefined || hasMinRole(role, 'developer')) return 'all';
  return hasMinRole(role, 'contributor') ? 'boards' : 'none';
}

export function devicePushPermit(): DevicePushPermit {
  const token = getStoredTenantToken();
  const scope = token && stepped?.token === token ? stepped.scope : scopeOfRole(token);
  return { scope, refused: () => { if (token) stepped = { token, scope: LOWER[scope] }; } };
}

export function devicePushScope(): DevicePushScope {
  return devicePushPermit().scope;
}

/** Whether everything on this device may go up: projects, tickets and chats as well as boards. */
export function mayPushDeviceWork(): boolean {
  return devicePushScope() === 'all';
}

/** Whether this role's boards are saved to the workspace. */
export function mayPushBoards(): boolean {
  return devicePushScope() !== 'none';
}
