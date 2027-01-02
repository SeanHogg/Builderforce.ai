import { memo, useEffect, useMemo, useState } from 'react';
import type { BoardState } from '@builderforce/knowledge-graph-view';
import { CreationCanvas } from '@/components/creation-canvas/CreationCanvas';
import { HostWorldProvider } from '@/components/creation-canvas/hostWorld/hostWorldContext';
import { HostedWorldGround } from '@/components/creation-canvas/hostWorld/HostedWorldGround';
import { post } from '../bridge/vscodeBridge';
import { makeT } from '../chat/chatLabels';
import { CanvasBoundary } from '../screens/CanvasBoundary';
import type { HostedBoardProps } from '../visualization/useHostedBoard';
import { OTHER_WORKSPACE } from './BoardAuthNotice';
import { HostProjectScope, HostRoomProviders } from './HostScopeProviders';
import { useBoardAuth } from './useBoardAuth';

/** Stands in for a board that failed: the World then says so for everything the board would have given it. */
function BoardCrashed({ onCrashed }: { onCrashed: (crashed: boolean) => void }) {
  useEffect(() => {
    onCrashed(true);
    return () => onCrashed(false);
  }, [onCrashed]);
  return null;
}

/**
 * THE SESSION'S BOARD UNDER THE EDITOR'S WORLD: the same canvas as on the web, reading and saving the session through the same API
 * with the same permissions, conflicts and undo. It draws no World of its own: it hands the World everything through `ports`.
 * Round it, and where it cannot be drawn, is the ground it stands on: the person's sessions and the towns (`HostedWorldGround`).
 */
export const HostedWorldBoard = memo(function HostedWorldBoard({ init, session, ports, world, log, onState }: HostedBoardProps) {
  const { state: phase, retry } = useBoardAuth(session, init.signedIn, init.tenantId);
  // Part of the one state told below: told by the stand-in itself, the `ready` of this component's own effect, which runs after it, hid it.
  const [crashed, setCrashed] = useState(false);
  const t = makeT(init.labels);
  const again = t('app.retry', 'Retry'), signIn = t('app.signIn', 'Sign in'), elsewhere = t('app.otherWorkspace', OTHER_WORKSPACE);
  const state = useMemo<BoardState>(() => {
    const action = { label: again, run: () => void retry() };
    if (phase === 'otherWorkspace') return { phase: 'failed', text: elsewhere, action };
    if (phase === 'failed') return { phase, action };
    if (phase === 'signedOut') return { phase, action: { label: signIn, run: () => post('signin') } };
    return { phase: phase === 'ready' && crashed ? 'crashed' : phase };
  }, [phase, crashed, again, elsewhere, retry, signIn]);
  useEffect(() => { onState(state); }, [onState, state]);
  const drawn = phase === 'ready' ? session : undefined;
  // With the workspace on its way or out of reach the World says so. Signed out there are this device's own sessions.
  const readable = phase === 'ready' || phase === 'none' || phase === 'signedOut';
  return <HostProjectScope project={init.project}><HostedWorldGround ports={ports} sessionId={drawn?.id} readable={readable}>{drawn && <CanvasBoundary fallback={<BoardCrashed onCrashed={setCrashed} />} resetKey={drawn.id}
    notice={init.labels['world.boardFailed'] ?? "This session's objects cannot be worked on here now."} retryLabel={init.labels['canvas.retry'] ?? 'Try again'}>
    <HostRoomProviders>
      <HostWorldProvider ports={ports} world={world} log={log}>
        <CreationCanvas key={drawn.id} sessionId={drawn.id} persistence={drawn.durable === false ? 'local' : 'server'}
          initialFocusId={drawn.focusId} focusRequest={drawn.focusRequest} />
      </HostWorldProvider>
    </HostRoomProviders>
  </CanvasBoundary>}</HostedWorldGround></HostProjectScope>;
});
