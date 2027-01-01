/**
 * THE credential of every web component this webview mounts. Their API client is the web app's (`@/lib/apiClient`), which reads
 * the tenant token from `setEmbedAuth()` at call time. `CanvasScreenProviders` installs this once, so no screen hands the token
 * over for itself: it is set before the children's first request, again on every re-mint, and cleared on sign-out (the host's
 * signed-out `init` carries a null token).
 *
 * The workspace comes with it: the web reads the one it works in from this token (`getStoredTenant`), which is where boards are
 * bound, pulled and pushed. A token for another workspace than the host's frame (`tenantId`) is not handed over.
 *
 * So does what the person lets leave for the platform: the host decides that, and the web's own policy, which refuses everything
 * until a page sets it, takes the host's answer. Without it no board is pulled or pushed here, whatever the token names.
 */
import { useEffect, useMemo } from 'react';
import { setEmbedAuth } from '@/lib/auth';
import { webPlatformPolicy } from '@/lib/localFirst/platformPolicy';
import { studioBootStarted, whenStudioRuntimeBooted } from '@/lib/localFirst/studioBoot';
import { getToken, onTokenChange, refreshToken } from '../bridge/vscodeBridge';
import { tokenIsElsewhere } from '../bridge/workspaceToken';
import { subscribeWebviewPolicy, webviewCapabilityInputs } from '../platform/platformPolicy';

export function useTokenBridge(tenantId?: number): void {
  const install = useMemo(() => {
    const hand = () => {
      const token = getToken();
      setEmbedAuth(tokenIsElsewhere(token, tenantId) ? null : token);
      const { synchronize, gatewayInference, connectedFeatures } = webviewCapabilityInputs();
      webPlatformPolicy().set({ synchronize, gatewayInference, connectedFeatures });
    };
    // While rendering: a child's effects, and the requests they send, run before this hook's own effect.
    hand();
    return hand;
  }, [tenantId]);
  useEffect(() => {
    const changed = () => {
      install();
      // What waited on this device for a workspace goes up now, not at the next edit.
      if (getToken() && studioBootStarted()) {
        void whenStudioRuntimeBooted().then((runtime) => runtime?.driver.trigger(), (error: unknown) => console.warn('[workspace] The board store did not start', error));
      }
    };
    // A token the API refused is dropped by the web client (`handleApiUnauthorized`), which announces it: ask for a new one.
    const renew = () => void refreshToken();
    changed();
    const off = [onTokenChange(changed), subscribeWebviewPolicy(changed)];
    window.addEventListener('bfembed:unauthorized', renew);
    return () => { for (const stop of off) stop(); window.removeEventListener('bfembed:unauthorized', renew); };
  }, [install]);
}
