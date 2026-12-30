import { Icon } from '@/components/ui/Icon';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { joinGuestRoom, getGuestDisplayName, setGuestDisplayName, type GuestRoomState } from '@/lib/guestRoomApi';
import { reportStudioFailure } from '@/lib/pendingWork';

/**
 * What an invite link lands on: pick a name, step into the shared session.
 *
 * Both entry points render this — the guest chat (`/brainstorm?room=`) and the
 * Creation Canvas (`/create/new?room=`). Joining is the same act either way, and
 * the join itself lives HERE rather than in each caller, so neither can forget to
 * persist the display name or to handle a room that filled up while the invitee
 * was reading the link.
 */
export function GuestRoomJoinCard({
  code, onJoined, blurb,
}: {
  code: string;
  /** The room this visitor just entered. */
  onJoined: (state: GuestRoomState) => void | Promise<void>;
  /** Surface-specific line under the title (defaults to the chat wording). */
  blurb?: string;
}) {
  const t = useTranslations('guestRoom');
  const [name, setName] = useState(() => getGuestDisplayName());
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const join = async () => {
    setJoining(true);
    setError(null);
    const chosen = name.trim() || t('defaultGuestName');
    setGuestDisplayName(chosen);
    const state = await joinGuestRoom(code, chosen);
    if (typeof state === 'string') {
      setError(state === 'unavailable' ? t('errorUnavailable') : t('errorGone'));
      setJoining(false);
      return;
    }
    // Still joining while the caller takes them into the room: a second press would join, and make a board, twice.
    try {
      await onJoined(state);
    } catch (cause) {
      void reportStudioFailure('guestRoom.joined', cause);
      setError(t('errorUnavailable'));
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="grj-root">
      <div className="grj-emoji" aria-hidden><Icon source="👋" size="1em" /></div>
      <div className="grj-title">{t('inviteTitle')}</div>
      <div className="grj-body">{blurb ?? t('inviteBody')}</div>
      <form className="grj-form" onSubmit={(e) => { e.preventDefault(); void join(); }}>
        <label className="grj-label" htmlFor={`grj-name-${code}`}>{t('yourName')}</label>
        <input
          id={`grj-name-${code}`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('namePlaceholder')}
          maxLength={40}
          className="grj-input"
        />
        <button type="submit" disabled={joining} className="grj-join">
          {joining ? t('joining') : t('joinSession')}
        </button>
      </form>
      {error && <p className="grj-error" role="alert">{error}</p>}
      <style>{`
        .grj-root { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 24px; text-align: center; color: var(--text-muted); }
        .grj-emoji { font-size: var(--font-size-page-title); }
        .grj-title { font-size: var(--font-size-card-title); font-weight: 600; color: var(--text-primary); }
        .grj-body { font-size: var(--font-size-small); line-height: 1.5; max-width: 360px; }
        .grj-form { display: flex; flex-direction: column; gap: 8px; width: 100%; max-width: 320px; margin-top: 6px; text-align: left; }
        .grj-label { font-size: var(--font-size-small); font-weight: 600; color: var(--text-primary); }
        .grj-input { width: 100%; box-sizing: border-box; padding: 9px 11px; font-size: var(--font-size-small); font-family: inherit; border: 1px solid var(--border-subtle); border-radius: var(--radius-lg); background: var(--bg-base); color: var(--text-primary); }
        .grj-join { padding: 10px 20px; font-size: var(--font-size-small); font-weight: 600; border: none; border-radius: var(--radius-lg); background: var(--accent); color: var(--text-on-accent); cursor: pointer; min-height: 40px; }
        .grj-join:disabled { opacity: 0.55; cursor: default; }
        .grj-error { margin: 0; font-size: var(--font-size-small); color: var(--danger); }
      `}</style>
    </div>
  );
}
