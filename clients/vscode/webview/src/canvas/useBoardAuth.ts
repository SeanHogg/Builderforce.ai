/**
 * May the board mount yet? The ONE answer the board screen (the chat panel's `WorkspaceScreen`) reads.
 *
 * The token itself is handed to the canvas's API client by `useTokenBridge` (`CanvasScreenProviders`). This hook only says
 * whether there is one.
 *
 * A board persisted on the server (`durable`) fires presence, ceremonies and its
 * session reads on mount — without a token every one of them is a 401 ("Missing or
 * malformed Authorization header"). It waits for the token, and asks for one itself:
 * the root only mints for its own sign-in gate, which a pinned on-device model skips
 * (that model frees the CHAT from needing an account; it does not free the board).
 * A local board (`durable === false`) never calls the gateway and mounts at once.
 */
import { useCallback, useEffect, useState } from 'react';
import { getToken, refreshToken, type InitData } from '../bridge/vscodeBridge';
import { useTokenReady } from '../bridge/workspaceToken';

/** `none`: no session, so no board. Otherwise why a server board is not drawn yet. */
export type BoardAuthState = 'ready' | 'none' | 'connecting' | 'failed' | 'signedOut';

export interface BoardAuth {
  state: BoardAuthState;
  retry: () => Promise<void>;
}

export function useBoardAuth(session: InitData['session'], signedIn: boolean): BoardAuth {
  const tokenReady = useTokenReady();
  const [failed, setFailed] = useState(false);

  const needsToken = !!session && session.durable !== false;

  // A mint that comes back empty is a gateway we cannot reach — say so, never spin.
  const retry = useCallback(async () => {
    setFailed(false);
    await refreshToken();
    if (!getToken()) setFailed(true);
  }, []);

  useEffect(() => {
    if (needsToken && signedIn && !getToken()) void retry();
  }, [needsToken, signedIn, retry]);

  const state: BoardAuthState = !session
    ? 'none'
    : !needsToken || tokenReady
      ? 'ready'
      : !signedIn
        ? 'signedOut'
        : failed
          ? 'failed'
          : 'connecting';
  return { state, retry };
}
