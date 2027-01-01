import { useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { getActiveCanvasSync, subscribeActiveCanvasSync, type CanvasSyncState } from '@/lib/activeCanvasSyncStatus';
import { useAuth } from '@/lib/AuthContext';
import { useOptionalActiveCanvas } from '@/lib/canvas/ActiveCanvasContext';
import { CANVAS_ROUTE } from '@/lib/canvas/canvasHost';
import type { useBoardRenames } from './useBoardRenames';

const SYNC_LABEL: Record<CanvasSyncState, string> = {
  online: 'synced',
  offline: 'offlineRetry',
  reconnecting: 'reconnecting',
  connecting: 'connecting',
};

/** Whether the open session is saved to the server: absent for a session kept on this device only, which has no connection to report. */
function SessionSync({ sessionId }: { sessionId: string }) {
  const t = useTranslations('sessions');
  const state = useSyncExternalStore(subscribeActiveCanvasSync, () => getActiveCanvasSync(sessionId), () => undefined);
  if (!state) return null;
  return <span className="nav-session__sync" role="status" aria-live="polite" data-state={state}>{t(SYNC_LABEL[state])}</span>;
}

/** Puts the session away: what it runs is released and All sessions opens. Nothing is deleted. Absent where there is no stage. */
function CloseSession({ sessionId, onNavigate }: { sessionId: string; onNavigate?: (() => void) | undefined }) {
  const t = useTranslations('sessions');
  const router = useRouter();
  const { hasTenant } = useAuth();
  const closeBoard = useOptionalActiveCanvas()?.closeBoard;
  if (!closeBoard) return null;
  const close = () => {
    onNavigate?.();
    router.push(CANVAS_ROUTE);
    closeBoard({ sessionId, persistence: hasTenant ? 'server' : 'local' });
  };
  return <button type="button" className="nav-session__close" onClick={close} aria-label={t('closeAria')} title={t('closeAria')}><Icon name="close" size={12} /></button>;
}

/**
 * The open session among Idea Town's rows: its name is changed here, its connection is said under the name, and it is put away
 * at the end. Key it by the session, so nothing typed for one session is shown for another.
 */
export function OpenSessionRow({ id, title, dot, hint, end, names: { refusals, rename, shownTitle }, onNavigate }: {
  id: string;
  /** The name the lists have, which lags a rename until they are read again. */
  title: string;
  dot: string;
  hint?: string | undefined;
  end?: ReactNode;
  names: Pick<ReturnType<typeof useBoardRenames>, 'refusals' | 'rename' | 'shownTitle'>;
  onNavigate?: (() => void) | undefined;
}) {
  const t = useTranslations('sessions');
  /** What is being typed; the lists read again meanwhile never replace it. */
  const [typed, setTyped] = useState<string | null>(null);
  /** The name given here, shown until the lists say something newer or the session did not take it. */
  const [given, setGiven] = useState<{ name: string; over: string; refusals: number } | null>(null);
  const settled = given?.over === title && given.refusals === refusals ? given.name : shownTitle(id, title);

  const commit = () => {
    setTyped(null);
    const name = typed?.trim();
    if (!name || name === settled) return;
    rename(id, settled, name);
    setGiven({ name, over: title, refusals });
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') event.currentTarget.blur();
    if (event.key !== 'Escape' || typed === null) return;
    // Ends the typing, and only that: the list it is in stays open.
    event.stopPropagation();
    setTyped(null);
  };

  return (
    <div className="nav-item active nav-session" aria-current="page" title={hint}>
      <span className="nav-item-icon"><span className="nav-item__dot" style={{ background: dot }} /></span>
      <span className="nav-session__name">
        <input
          data-testid="canvas-session-title"
          className="nav-session__title"
          aria-label={t('renameAria')}
          value={typed ?? settled}
          onChange={(event) => setTyped(event.target.value)}
          onBlur={commit}
          onKeyDown={onKeyDown}
        />
        <SessionSync sessionId={id} />
      </span>
      {end}
      <CloseSession sessionId={id} onNavigate={onNavigate} />
    </div>
  );
}
