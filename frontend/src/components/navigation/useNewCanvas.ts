import { useCallback, useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';
import { useOptionalProjectScope } from '@/lib/ProjectScopeContext';
import { startGuestCreationSession } from '@/lib/guestPromptCapture';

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
 */
export function useNewCanvas(onNavigate?: () => void): { newCanvas: () => void } {
  const router = useRouter();
  const { hasTenant } = useAuth();
  const currentProject = useOptionalProjectScope()?.currentProject ?? null;
  const pathname = usePathname();
  /** A board is being made and the route has not moved yet: a second call would make a second board. */
  const inFlight = useRef(false);
  // The navigation landed (the route changed): the next call is a new app again.
  useEffect(() => { inFlight.current = false; }, [pathname]);

  const newCanvas = useCallback(() => {
    if (inFlight.current) return;
    inFlight.current = true;
    // The board stack loads on the click, not on every first paint (root-closure guard).
    void (async () => {
      try {
        const { createLocalCreationSession } = await import('@/lib/pendingWork');
        const tie = hasTenant && currentProject ? { id: currentProject.id, name: currentProject.name } : undefined;
        onNavigate?.();
        router.push(`/create/${hasTenant ? createLocalCreationSession('', undefined, tie) : startGuestCreationSession('', { surface: 'brain' })}`);
      } catch (error) {
        inFlight.current = false;
        const { reportStudioFailure } = await import('@/lib/pendingWork');
        void reportStudioFailure('useNewCanvas', error);
      }
    })();
  }, [hasTenant, onNavigate, router, currentProject]);

  return { newCanvas };
}
