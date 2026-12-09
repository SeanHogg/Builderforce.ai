/**
 * "Is there a real, readable workspace behind this screen?" — asked once,
 * answered here, so every gate a guest meets asks the same question.
 *
 * The name is historical: guests used to preview the product over a sample
 * workspace. They no longer do — a signed-out visitor sees each destination's
 * marketing teaser (`ConditionalAppShell`) and only their own local-first
 * canvas mounts — so this hook now answers only the gate's question.
 *
 * ── WHY IT WAITS FOR `ready` ─────────────────────────────────────────────────
 * The session is read off the device, so it is invisible on the server render
 * and the first hydrated frame FOR EVERYONE. Until it has been read, `ready` is
 * false and a gate renders nothing rather than flashing a wall at a member.
 *
 * Through `useViewerSession` rather than `useAuth`: the gates this feeds are
 * compiled into the canvas, which renders in surfaces with no AuthProvider above
 * it (the VS Code panel), where `useAuth()` throws.
 */

import { useViewerSession } from '@/lib/viewerSession';

export interface SampleWorkspaceState {
  /** The session has been read off the device; `signedIn` is usable. */
  ready: boolean;
  /** There is a real, readable workspace behind this screen. */
  signedIn: boolean;
}

export function useSampleWorkspace(): SampleWorkspaceState {
  const { ready, hasTenant } = useViewerSession();
  return { ready, signedIn: hasTenant };
}
