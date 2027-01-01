/** Waiting for the workspace's token: the one answer to "may this screen read account data yet?". */
import { useSyncExternalStore } from 'react';
import { getToken, onTokenChange, refreshToken } from './vscodeBridge';

const hasToken = (): boolean => !!getToken();

/** Whether the host has given this webview a token, now and after every re-mint or sign-out. */
export function useTokenReady(): boolean {
  return useSyncExternalStore(onTokenChange, hasToken, hasToken);
}

/** Resolves once there is a token, asking the host for one when there is none. Rejects when the host has none to give, so no request is ever sent without it. */
export async function requireToken(): Promise<void> {
  if (hasToken()) return;
  await refreshToken();
  if (!hasToken()) throw new Error('The workspace token is not available.');
}
