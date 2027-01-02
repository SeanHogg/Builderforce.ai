import { useEffect, useMemo, type ReactNode } from 'react';
import { ComposerCommandsProvider } from '@seanhogg/builderforce-brain-embedded';
import { CreationCanvas } from '@/components/creation-canvas/CreationCanvas';
import { useSessionGone } from '@/components/creation-canvas/hostWorld/useSessionGone';
import { askForSessionChat } from '@/lib/canvas/sessionChatAsked';
import { WorldSessionsProvider, useWorldSessions } from '@/lib/canvas/WorldSessionsContext';
import { sanitizeCanvasSurface } from '@/lib/canvasSurfaces';
import { post, type InitData } from '../bridge/vscodeBridge';
import { HostScopeProviders } from './HostScopeProviders';
import { useSessionEntry } from './useSessionEntry';

const sessionGone = (sessionId: string) => post('session.gone', { sessionId });

/** Tells the host of a session that was deleted in this tab's World. */
function Gone({ id }: { id: string }) {
  useSessionGone(useWorldSessions(id), id, sessionGone);
  return null;
}

/** The editor tab's board. Its own composer has the board's `/` commands, as on the web; the editor's `chat`, one of its surfaces, has its own (`EditorChat`). */
export function EditorBoard({ init, session, chat }: { init: InitData; session: NonNullable<InitData['session']>; chat: ReactNode }) {
  const { id, chat: chatAsked, focusRequest } = session;
  const { surface, prompt, asked } = useSessionEntry(session);
  // The host opened this tab for the session's conversation: the board opens it as when it is asked for in the World.
  useEffect(() => { if (chatAsked) askForSessionChat(id); }, [chatAsked, focusRequest, id]);
  const here = useMemo(() => [id], [id]);
  return (
    <HostScopeProviders project={init.project}>
      {/* Its World has the person's other sessions round this one, as on the web. */}
      <WorldSessionsProvider here={here} showing={id}>
        <Gone id={id} />
        <ComposerCommandsProvider>
          <CreationCanvas
            sessionId={id}
            // A board with no account behind it cannot be written to the
            // gateway — every read would 401 — so it persists in this panel,
            // exactly as the signed-out chat transcript already did.
            persistence={session.durable === false ? 'local' : 'server'}
            initialSurface={surface ?? sanitizeCanvasSurface(init.surface)}
            initialPrompt={prompt}
            {...asked}
            // WRAPPED, because where the conversation sits is the canvas's
            // business and not the chat's: the same component also renders
            // standalone when no board could be drawn, and it must not carry a
            // box positioned against a board that is not there.
            hostSurfaces={{ chat: <div className="bf-canvas-chat-surface">{chat}</div> }}
          />
        </ComposerCommandsProvider>
      </WorldSessionsProvider>
    </HostScopeProviders>
  );
}
