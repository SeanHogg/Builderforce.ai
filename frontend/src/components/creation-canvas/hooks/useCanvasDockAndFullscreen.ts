/** The Brain dock preferences and full-screen mode. */
import { useCallback, useEffect } from 'react';
import { isBrainAutoApprove } from '@/lib/brain/autoApprove';
import { type BrainDockPreferences, readBrainDockPreferences, writeBrainDockPreferences } from '../brainDockPreferences';
import { readCanvasSurface } from '@/lib/canvasSurfaces';
import { trackActivity } from '@/lib/activity/tracker';
import { canvasSurface } from '@/lib/canvasHost';
import { useCanvasRefsSlice, useCanvasSurfaceSlice, useCanvasViewSlice } from '../canvasBoardSlices';
import { useCanvasHost } from '../canvasHostContext';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useSessionDisplaySlice, useSessionDockSlice, useSessionProposalsSlice } from '../chrome/canvasSessionSlices';

export function useCanvasDockAndFullscreen() {
  const { initialSurface } = useCanvasHost();
  const { sessionId } = useCanvasSessionFacts();
  const { autoApplyRef, shellRef } = useCanvasRefsSlice();
  const { comparisonModelIds, setSurfaceState } = useCanvasSurfaceSlice();
  const { phoneViewport } = useCanvasViewSlice();
  const { fullscreen, setFullscreen, nativeFullscreenRef } = useSessionDisplaySlice();
  const { setBrainDock } = useSessionDockSlice();
  const { setAutoApply } = useSessionProposalsSlice();
  useEffect(() => {
    const enabled = isBrainAutoApprove();
    autoApplyRef.current = enabled;
    setAutoApply(enabled);
  }, [autoApplyRef, setAutoApply]);

  useEffect(() => { setBrainDock(readBrainDockPreferences()); }, [setBrainDock]);
  // BRAIN NEVER AUTO-COVERS A PHONE. The stored (and default) preference is a docked
  // rail standing open, which is the desktop. At phone width that same preference is a
  // sheet over the board, so the first paint that learns it is a phone closes it without
  // writing — a reload must not cover the surface, and a desktop that last left Brain
  // open must not find it shut when they come back. The launcher is how it opens.
  useEffect(() => {
    if (!phoneViewport) return;
    setBrainDock((current) => (current.open ? { ...current, open: false } : current));
  }, [phoneViewport, setBrainDock]);
  // URL entries provide a surface. Embedded canvases without one keep their preference.
  useEffect(() => {
    if (initialSurface || comparisonModelIds.length >= 2) return;
    setSurfaceState(readCanvasSurface());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Restore on mount only.
  }, []);

  /**
   * Persist AND report the layout the user chose. The signal is what lets the
   * shipped default become the layout people actually prefer instead of a guess.
   * A resize drag passes persist=false so the board reflows live without writing
   * storage — and firing a preference signal — on every pointer move.
   */
  const updateBrainDock = useCallback((patch: Partial<BrainDockPreferences>, persist = true) => {
    setBrainDock((current) => {
      const next = { ...current, ...patch };
      if (persist) {
        writeBrainDockPreferences(next);
        trackActivity('creation_brain_dock_preference', { sessionId, metadata: { clientSurface: canvasSurface(), ...next } });
      }
      return next;
    });
  }, [sessionId, setBrainDock]);

  /**
   * Fill the screen with the board, natively where the browser offers it and by
   * taking over the viewport where it does not.
   *
   * iOS Safari exposes no element Fullscreen API at all, so the button used to
   * report "full screen unavailable" on the one class of device where handing the
   * whole screen to the canvas is worth the most. The CSS fallback (see
   * `[data-fullscreen]` in the stylesheet) pins the shell over the app chrome and
   * the mobile bottom bar, which is the same result the native call would give.
   */
  const toggleFullscreen = useCallback(() => {
    const shell = shellRef.current;
    if (typeof document === 'undefined' || !shell) return;
    if (document.fullscreenElement) { void document.exitFullscreen?.().catch(() => undefined); return; }
    if (fullscreen) { setFullscreen(false); return; }
    const request = document.fullscreenEnabled ? shell.requestFullscreen?.() : undefined;
    if (request) void request.catch(() => setFullscreen(true));
    else setFullscreen(true);
  }, [fullscreen, setFullscreen, shellRef]);

  useEffect(() => {
    // Only the native path owns the flag while IT is what is on screen. Without
    // this guard a `fullscreenchange` fired by anything else on the page (a video,
    // say) would silently drop the canvas out of the CSS fallback.
    const sync = () => {
      const native = !!document.fullscreenElement && document.fullscreenElement === shellRef.current;
      if (!native && !nativeFullscreenRef.current) return;
      nativeFullscreenRef.current = native;
      setFullscreen(native);
    };
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, [nativeFullscreenRef, setFullscreen, shellRef]);

  // Escape leaves the CSS fallback, the way it leaves native full screen — the
  // browser handles that key itself only when the browser put us there.
  useEffect(() => {
    if (!fullscreen || nativeFullscreenRef.current) return;
    // One press does one thing: a key something else took is not this one's, and this one is marked as taken.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      setFullscreen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [fullscreen, nativeFullscreenRef, setFullscreen]);
  return { updateBrainDock, toggleFullscreen };
}
