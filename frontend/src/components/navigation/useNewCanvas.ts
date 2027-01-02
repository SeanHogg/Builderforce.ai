import { useCallback, useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useViewerSession } from '@/lib/viewerSession';
import { useOptionalProjectScope } from '@/lib/ProjectScopeContext';
import { createLocalCreationSession, reportStudioFailure } from '@/lib/pendingWork';
import { startGuestCreationSession } from '@/lib/guestPromptCapture';
import { canvasSessionPath } from '@/lib/canvas/canvasHost';
import { leaveForBoard } from '@/lib/canvas/leaveForBoard';

/**
 * The board still being written, and the press that will open it. Held by the module, not the hook: the
 * project menu unmounts at the press, and pressing New again from it, or from another page, opens THIS
 * board from there instead of making a second one. Let go of when that press's wait ends.
 */
let making: { boardId: string; press: object } | null = null;

/**
 * Start a new app (a canvas) — the ONE owner of that action, called by the rail's
 * "New app" row.
 *
 * The board is made on this device FIRST — in the workspace when there is one,
 * unbound for a guest — and the sync driver sends it; it is real work the moment it
 * exists, with or without a network. Born in a project scope, it carries the
 * project card (the tie syncs as an object, checked by the server for tenant and
 * access), so "Tied to this project" lists it with no server round trip. A guest
 * has no projects, so no card.
 *
 * Optional project scope: the hook mounts in shells without the provider and
 * degrades to an untied board.
 *
 * `newCanvas` answers whether the page is being left; false means the person went
 * elsewhere meanwhile, or the attempt failed, so a busy state can clear.
 */
export function useNewCanvas(onNavigate?: () => void): { newCanvas: () => boolean | Promise<boolean> } {
  const router = useRouter();
  const { hasTenant } = useViewerSession();
  const scope = useOptionalProjectScope();
  const currentProject = scope?.currentProject ?? scope?.hostProject ?? null;
  const pathname = usePathname();
  /** A press here is on its way and the route has not moved yet: a second call would make a second board. */
  const leaving = useRef(false);
  // The navigation landed (the route changed): the next call is a new app again.
  useEffect(() => { leaving.current = false; }, [pathname]);

  const newCanvas = useCallback((): boolean | Promise<boolean> => {
    if (leaving.current) return true;
    leaving.current = true;
    const press = {};
    const settle = (left: boolean): boolean => {
      if (making?.press === press) making = null;
      if (!left) leaving.current = false;
      return left;
    };
    const failed = (error: unknown): boolean => {
      void reportStudioFailure('useNewCanvas', error);
      return settle(false);
    };
    try {
      const tie = hasTenant && currentProject ? { id: currentProject.id, name: currentProject.name } : undefined;
      onNavigate?.();
      const boardId = making?.boardId
        ?? (hasTenant ? createLocalCreationSession('', undefined, tie) : startGuestCreationSession('', { surface: 'brain' }));
      making = { boardId, press };
      const going = leaveForBoard(boardId, (id) => { if (making?.press === press) router.push(canvasSessionPath(id)); });
      return typeof going === 'boolean' ? settle(going) : going.then(settle, failed);
    } catch (error) {
      return failed(error);
    }
  }, [hasTenant, onNavigate, router, currentProject]);

  return { newCanvas };
}
