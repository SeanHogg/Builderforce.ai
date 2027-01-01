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
import { tokenIsElsewhere, useTokenElsewhere, useTokenReady } from '../bridge/workspaceToken';

/**
 * `none`: no session, so no board. Otherwise why a server board is not drawn yet. `otherWorkspace`: the token the host gives acts in
 * another workspace than the one selected, also after a new one was asked for, so the board would be read from, and saved to, the wrong one.
 */
export type BoardAuthState = 'ready' | 'none' | 'connecting' | 'failed' | 'signedOut' | 'otherWorkspace';

export interface BoardAuth {
  state: BoardAuthState;
  retry: () => Promise<void>;
}

export function useBoardAuth(session: InitData['session'], signedIn: boolean, tenantId?: number): BoardAuth {
  const tokenReady = useTokenReady();
  const elsewhere = useTokenElsewhere(tenantId);
  const [failed, setFailed] = useState(false);

  const needsToken = !!session && session.durable !== false;

  // A mint that comes back empty is a gateway we cannot reach — say so, never spin.
  const retry = useCallback(async () => {
    setFailed(false);
    await refreshToken();
    if (!getToken() || tokenIsElsewhere(getToken(), tenantId)) setFailed(true);
  }, [tenantId]);

  useEffect(() => {
    if (needsToken && signedIn && (elsewhere || !getToken())) void retry();
  }, [needsToken, signedIn, elsewhere, retry]);

  const state: BoardAuthState = !session
    ? 'none'
    : !needsToken || (tokenReady && !elsewhere)
      ? 'ready'
      : !signedIn
        ? 'signedOut'
        : !failed
          ? 'connecting'
          : elsewhere ? 'otherWorkspace' : 'failed';
  return { state, retry };
}
