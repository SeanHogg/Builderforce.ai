'use client';

import { useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { fetchProject } from '@/lib/api';
import { ensureIdeProjectForStorage } from '@/lib/ideProjectsApi';
import { creationSessionsApi } from '@/lib/builderforceApi';
import type { CanvasLens } from '@/lib/canvasLens';
import { openedBoardHref } from '@/lib/openedBoardHref';
import { LEGACY_CREATION_ROUTE_PARAM } from '@/lib/canvas/legacyCreationRoute';
import { namesProjectChat, studioChatHref, studioChatLinkFrom } from '@/lib/studio/studioDeepLink';

/**
 * Resolve a legacy storage-project reference into its Builder object on Canvas — the App
 * surface, on that object. A link that names a project CHAT opens Studio instead, where
 * project chats live beside the editor (`lib/studio/studioDeepLink.ts`). `lens` picks the
 * lens the board opens in; `onUnresolved` replaces the redirect to the Build list when the
 * board can't be resolved, so a caller can fall back to its own screen.
 */
export function BuildCanvasRedirect({ projectRef, lens, onUnresolved }: { projectRef: string; lens?: CanvasLens; onUnresolved?: () => void }) {
  const router = useRouter();
  const onUnresolvedRef = useRef(onUnresolved);
  useEffect(() => { onUnresolvedRef.current = onUnresolved; }, [onUnresolved]);
  const search = new URLSearchParams(useSearchParams());
  // ActivityTracker removes this marker. That must not restart project resolution.
  search.delete(LEGACY_CREATION_ROUTE_PARAM);
  const destinationSearch = search.toString();

  useEffect(() => {
    if (!projectRef) return;
    let cancelled = false;
    const searchParams = new URLSearchParams(destinationSearch);
    const chatLink = studioChatLinkFrom(searchParams);
    const fallback = () => {
      if (cancelled) return;
      if (onUnresolvedRef.current) onUnresolvedRef.current();
      else router.replace('/create?filter=build');
    };
    void (async () => {
      const project = await fetchProject(projectRef);
      if (namesProjectChat(chatLink)) {
        if (!cancelled) router.replace(studioChatHref(project.id, chatLink));
        return;
      }
      // A project started in Studio has no build record yet; this binds one in
      // place, so it lands on a board the same way a canvas-born app does.
      const build = await ensureIdeProjectForStorage(project.id);
      const opened = await creationSessionsApi.openIdeProject(build.id);
      if (cancelled) return;
      router.replace(openedBoardHref(opened, {
        surface: 'app',
        prompt: searchParams.get('prompt'),
      }, lens));
    })().catch(fallback);
    return () => { cancelled = true; };
  }, [projectRef, router, destinationSearch, lens]);

  return null;
}
