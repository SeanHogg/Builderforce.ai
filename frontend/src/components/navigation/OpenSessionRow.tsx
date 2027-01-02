import { useSyncExternalStore, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { getActiveCanvasSync, subscribeActiveCanvasSync, type CanvasSyncState } from '@/lib/activeCanvasSyncStatus';
import { useAuth } from '@/lib/AuthContext';
import { useOptionalActiveCanvas } from '@/lib/canvas/ActiveCanvasContext';
import { CANVAS_LIBRARY_PATH } from '@/lib/canvas/canvasHost';
import { useLeaveBoardGuard } from './useLeaveBoardGuard';
import { useTypedName, type BoardNames } from './useTypedName';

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

/** Puts the session away: what it runs is released and All sessions opens. Nothing is deleted. Work going on in it would end, so that is asked first. Absent where there is no stage. */
function CloseSession({ sessionId, onNavigate }: { sessionId: string; onNavigate?: (() => void) | undefined }) {
  const t = useTranslations('sessions');
  const router = useRouter();
  const { hasTenant } = useAuth();
  const canvas = useOptionalActiveCanvas();
  const mayStop = useLeaveBoardGuard();
  if (!canvas?.closeBoard) return null;
  const close = async () => {
    if (canvas.works(sessionId) && !(await mayStop(true))) return;
    onNavigate?.();
    router.push(CANVAS_LIBRARY_PATH);
    canvas.closeBoard({ sessionId, persistence: hasTenant ? 'server' : 'local' });
  };
  return <button type="button" className="nav-session__close" onClick={() => void close()} aria-label={t('closeAria')} title={t('closeAria')}><Icon name="close" size={12} /></button>;
}

/**
 * The open session among Idea Town's rows: its name is changed here, its connection is said under the name, and it is put away
 * at the end. Key it by the session, so nothing typed for one session is shown for another.
 */
export function OpenSessionRow({ id, title, dot, hint, end, names, onNavigate }: {
  id: string;
  title: string;
  dot: string;
  hint?: string | undefined;
  end?: ReactNode;
  names: BoardNames;
  onNavigate?: (() => void) | undefined;
}) {
  const t = useTranslations('sessions');
  const name = useTypedName(id, title, names);

  return (
    <div className="nav-item active nav-session" aria-current="page" title={hint}>
      <span className="nav-item-icon"><span className="nav-item__dot" style={{ background: dot }} /></span>
      <span className="nav-session__name">
        <input data-testid="canvas-session-title" className="nav-session__title" aria-label={t('renameAria')} {...name} />
        <SessionSync sessionId={id} />
      </span>
      {end}
      <CloseSession sessionId={id} onNavigate={onNavigate} />
    </div>
  );
}
