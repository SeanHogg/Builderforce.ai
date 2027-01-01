/** Waiting for the workspace's token: the one answer to "may this screen read account data yet?", and "is it this workspace's?". */
import { useSyncExternalStore } from 'react';
import { tenantIdFromToken } from '@/lib/tokenClaims';
import { getToken, onTokenChange } from './vscodeBridge';

const hasToken = (): boolean => !!getToken();

/** Whether the host has given this webview a token, now and after every re-mint or sign-out. */
export function useTokenReady(): boolean {
  return useSyncExternalStore(onTokenChange, hasToken, hasToken);
}

/**
 * Whether a token acts in another workspace than the one the host's frame is for: for a moment while a workspace switch is under
 * way, and for longer only when something is wrong. One side that names no workspace contradicts nothing.
 */
export function tokenIsElsewhere(token: string | null, tenantId: number | undefined): boolean {
  const named = tenantIdFromToken(token);
  return named !== null && tenantId !== undefined && named !== String(tenantId);
}

export function useTokenElsewhere(tenantId: number | undefined): boolean {
  const read = () => tokenIsElsewhere(getToken(), tenantId);
  return useSyncExternalStore(onTokenChange, read, read);
}
