/**
 * What a signed-in role may push of a device's work: the ONE client-side mirror of the server's
 * first-bind policy (`mayBindSyncDestination`), read by the web client, VS Code and the Chrome
 * extension before they send. A developer and above pushes everything, a contributor pushes boards
 * only, a viewer pushes nothing. A token that names no role is left to the server.
 *
 * When the server refuses a push all the same, the membership grants less than the token says: the
 * scope steps down (everything, then boards, then nothing) for as long as that token is the session's.
 */
import { hasMinRole } from './roles';

export type DevicePushScope = 'all' | 'boards' | 'none';

/** What may be pushed now, and how the caller says the server refused it. */
export interface DevicePushPermit {
  scope: DevicePushScope;
  /** The server refused a push at this scope: the next permit for the same token is one step lower. */
  refused(): void;
}

/** The session's token and the role it names. */
export interface DevicePushSession {
  token: string | null | undefined;
  role: string | undefined;
}

const LOWER: Record<DevicePushScope, DevicePushScope> = { all: 'boards', boards: 'none', none: 'none' };

function scopeOfRole(role: string | undefined): DevicePushScope {
  if (role === undefined || hasMinRole(role, 'developer')) return 'all';
  return hasMinRole(role, 'contributor') ? 'boards' : 'none';
}

/** One gate per client: it remembers the step down the server's answer made, and the token it was given to. */
export function createDevicePushGate(): (session: DevicePushSession) => DevicePushPermit {
  let stepped: { token: string; scope: DevicePushScope } | undefined;
  return ({ token, role }) => {
    const scope = token && stepped?.token === token ? stepped.scope : scopeOfRole(role);
    return { scope, refused: () => { if (token) stepped = { token, scope: LOWER[scope] }; } };
  };
}
