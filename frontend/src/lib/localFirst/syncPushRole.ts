/**
 * What the signed-in role may push of this device's work.
 *
 * The rule is `createDevicePushGate` (`@builderforce/tenant-role`), which VS Code and Chrome share: a
 * developer and above pushes everything, a contributor pushes boards only (`isCanvasOnlyPush` says what
 * those are), a viewer pushes nothing. A push outside that is refused with `destination_bind_forbidden` every time, so the driver
 * does not ask. The role is read from the workspace token, which is the most the server will grant (it
 * runs a request with the LOWER of the token's role and the membership's). A token that names no role
 * is left to the server.
 *
 * When the server answers a push with that refusal all the same, the membership grants less than the
 * token says: the scope steps down (everything, then boards, then nothing) for as long as that token is
 * the session's. A new token, which any change of workspace or role brings, starts from its own role.
 */
import { createDevicePushGate, type DevicePushPermit, type DevicePushScope } from '@builderforce/tenant-role';
import { getStoredTenantToken } from '../auth';
import { decodeTokenClaims } from '../tokenClaims';

export type { DevicePushPermit, DevicePushScope };

const gate = createDevicePushGate();

export function devicePushPermit(): DevicePushPermit {
  const token = getStoredTenantToken();
  return gate({ token, role: decodeTokenClaims(token).role });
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
