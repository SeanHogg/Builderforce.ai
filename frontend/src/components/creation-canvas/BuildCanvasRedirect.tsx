'use client';

import { CANVAS_APPS_LIBRARY_PATH } from '@/lib/canvas/canvasHost';
import { useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { fetchProject } from '@/lib/api';
import { ensureIdeProjectForStorage } from '@/lib/ideProjectsApi';
import { brain, creationSessionsApi, type TicketKind } from '@/lib/builderforceApi';
import type { WorkspaceReading } from '@/lib/workspaceViews';
import { reportBackgroundFailure } from '@/lib/reportError';
import { openedBoardHref } from '@/lib/openedBoardHref';
import { LEGACY_CREATION_ROUTE_PARAM } from '@/lib/canvas/legacyCreationRoute';
import { namesProjectChat, canvasPublishLinkFrom, canvasChatLinkFrom } from '@/lib/canvas/canvasDeepLink';

/** Resolve project, task and chat deep links into their existing Canvas session and focused object. */
export function BuildCanvasRedirect({ projectRef, defaultReading = 'preview', onUnresolved }: { projectRef: string; defaultReading?: WorkspaceReading; onUnresolved?: () => void }) {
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
    const chatLink = canvasChatLinkFrom(searchParams);
    const fallback = () => {
      if (cancelled) return;
      if (onUnresolvedRef.current) onUnresolvedRef.current();
      else router.replace(CANVAS_APPS_LIBRARY_PATH);
    };
    void (async () => {
      const project = await fetchProject(projectRef);
      if (cancelled) return;
      const publish = canvasPublishLinkFrom(searchParams);
      const publishing = publish.openPublish || Boolean(publish.prescriptionId);
      let chatId = chatLink.chatId;
      if (namesProjectChat(chatLink)) {
        if (chatId != null && (await brain.getChat(chatId)).projectId !== project.id) {
          fallback();
          return;
        }
        if (chatLink.ticket) {
          const { kind, ref } = chatLink.ticket;
          if (chatId == null) {
            const linked = await brain.listTicketChats(kind as TicketKind, ref);
            if (cancelled) return;
            const existing = linked.find(chat => chat.projectId === project.id && !chat.isArchived && !chat.mergedIntoChatId);
            chatId = existing?.chatId ?? (await brain.createChat({ projectId: project.id })).id;
          }
          if (cancelled) return;
          await brain.linkChatTicket(chatId, { kind: kind as TicketKind, ref, linkType: 'linked' });
        }
        if (chatId != null && !publishing) {
          const chat = await creationSessionsApi.openResource('chat', chatId);
          if (!cancelled) router.replace(openedBoardHref(chat, { surface: 'chat', prompt: searchParams.get('prompt') }));
          return;
        }
      }
      // A project started in Studio has no build record yet; this binds one in
      // place, so it lands on a board the same way a canvas-born app does.
      const build = await ensureIdeProjectForStorage(project.id);
      const opened = await creationSessionsApi.openIdeProject(build.id);
      if (cancelled) return;

      router.replace(openedBoardHref(opened, {
        surface: 'app',
        reading: publishing ? 'preview' : defaultReading,
        storageProject: publishing ? String(project.id) : null,
        chat: chatId == null ? null : String(chatId),
        panel: publish.openPublish || publish.prescriptionId ? 'publish' : null,
        prescription: publish.prescriptionId,
        prompt: searchParams.get('prompt'),
      }));
    })().catch((error: unknown) => {
      void reportBackgroundFailure({ title: 'OpenProjectBoardFailed', message: String(error), level: 'warning' });
      fallback();
    });
    return () => { cancelled = true; };
  }, [projectRef, router, destinationSearch, defaultReading]);

  return null;
}
