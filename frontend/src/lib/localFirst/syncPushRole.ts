/**
 * Whether the signed-in role may push this device's work at all.
 *
 * Mirrors the server's one first-bind policy (`mayBindSyncDestination`, developer and above): a viewer
 * or contributor pushing is refused with `destination_bind_forbidden` every time, so the driver does
 * not ask. The role is read from the workspace token, which is the most the server will grant (it runs
 * a request with the LOWER of the token's role and the membership's). A token that names no role is
 * left to the server.
 */
import { hasMinRole } from '@builderforce/tenant-role';
import { getStoredTenantToken } from '../auth';
import { decodeTokenClaims } from '../tokenClaims';

export function mayPushDeviceWork(): boolean {
  const { role } = decodeTokenClaims(getStoredTenantToken());
  return role === undefined || hasMinRole(role, 'developer');
}
