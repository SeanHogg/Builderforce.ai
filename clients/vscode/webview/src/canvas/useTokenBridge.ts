/**
 * THE credential of every web component this webview mounts. Their API client is the web app's (`@/lib/apiClient`), which reads
 * the tenant token from `setEmbedAuth()` at call time. `CanvasScreenProviders` installs this once, so no screen hands the token
 * over for itself: it is set before the children's first request, again on every re-mint, and cleared on sign-out (the host's
 * signed-out `init` carries a null token).
 */
import { useEffect, useState } from 'react';
import { setEmbedAuth } from '@/lib/auth';
import { getToken, onTokenChange, refreshToken } from '../bridge/vscodeBridge';

export function useTokenBridge(): void {
  // During the first render: a child's effects, and the requests they send, run before this hook's own effect.
  useState(() => setEmbedAuth(getToken()));
  useEffect(() => {
    const install = () => setEmbedAuth(getToken());
    // A token the API refused is dropped by the web client (`handleApiUnauthorized`), which announces it: ask for a new one.
    const renew = () => void refreshToken();
    install();
    const off = onTokenChange(install);
    window.addEventListener('bfembed:unauthorized', renew);
    return () => { off(); window.removeEventListener('bfembed:unauthorized', renew); };
  }, []);
}
