/**
 * The left panel's SESSIONS (PRD 21 §3.2).
 *
 * "Today `Sidebar.tsx` renders `NAV_GROUPS`, so the persistent surface is a site
 * map and the person's own work appears nowhere." This is the person's own work:
 * **Active** (the board on the stage, with a live
 * dot) and **Recents** — the durable sessions plus any account-less draft this
 * browser still holds, because an unclaimed board is the work most at risk of
 * being lost and therefore the work that most needs to be visible.
 *
 * It reads `fetchRecentCanvases()`, `listPendingDrafts()` and the device's own workspace boards
 * (`listWorkspaceBoards()`, from the replica) — the shared answers to "what was I working on".
 * The replica is why a board made a moment ago, or while offline, is listed before the server
 * has heard of it, and why the list is whole with no network.
 *
 * When a Project is scoped in the TopBar, Recents filters to it: sessions tied
 * to that project (directly, or via a tied folder) plus a separate "Unfiled"
 * bucket for anything not yet organized — nothing disappears just because it
 * hasn't been filed. Starting a new app is the rail's "New app" row
 * (`navigation/RailTop`, via `useNewCanvas`); the "All apps" link here goes to
 * the Create library (`/create`), which is the ONE place sessions and folders are organized — renamed, filed,
 * merged, archived and tied to a Project. A second slide-out that did the same
 * things from this caret used to exist; two surfaces for one job meant whoever
 * found one never learned the other was there.
 */

import { CANVAS_ROUTE, DEVICE_BOARD_ROUTE, canvasSegmentOf, canvasSessionPath } from '@/lib/canvas/canvasHost';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { readSession, readSessionJson, removeSession, writeSession } from '@/lib/storage';
import { useAuth } from '@/lib/AuthContext';
import { useOptionalProjectScope } from '@/lib/ProjectScopeContext';
import { creationSessionsApi } from '@/lib/builderforceApi';
import { invalidateRecentCanvases, reportStudioFailure, updateLocalCreationSession } from '@/lib/pendingWork';
import { useRecentBoards, type RecentEntry } from '@/components/navigation/useRecentBoards';
import { useOptionalActiveCanvas } from '@/lib/canvas/ActiveCanvasContext';
import { Icon } from '@/components/ui/Icon';
import { CanvasSyncBadge } from '@/components/canvas/CanvasSyncBadge';
import { usePointerResize } from '@/lib/usePointerResize';
import {
  SESSION_LIST_MAX_HEIGHT,
  SESSION_LIST_MIN_HEIGHT,
  clampSessionListHeight,
  readSessionListHeight,
  writeSessionListHeight,
} from '@/lib/sessionListPreferences';

/** How far one arrow-key press resizes the panel. */
const RESIZE_STEP = 24;

/** How many sessions the panel lists before deferring to the canvas library. */
const RECENT_LIMIT = 8;

export function SessionList({ onNavigate }: { onNavigate?: () => void }) {
  const t = useTranslations('sessions');
  const tc = useTranslations('common');
  const router = useRouter();
  const pathname = usePathname() || '';
  const { hasTenant, tenant, user } = useAuth();
  // Optional variant: SessionList can mount in shells without a project scope
  // provider, same as TenantProjectSwitcher — it degrades to unfiltered.
  const projectScope = useOptionalProjectScope();
  const currentProjectId = projectScope?.currentProjectId ?? null;

  const stage = useOptionalActiveCanvas();
  const currentId = pathname === DEVICE_BOARD_ROUTE ? stage?.active?.sessionId ?? null : canvasSegmentOf(pathname);
  const { entries, recent, setRecent, drafts, deviceBoards, readDevice, loading } = useRecentBoards(currentProjectId, currentId ?? pathname);
  // Null keeps the default 42%-of-rail height (globals.css) until a drag sets
  // an explicit px value. Seeded from a stored preference, or — the first
  // time this browser sees the panel — from its own rendered height, so the
  // very first drag starts from where the panel already visually is rather
  // than snapping to an arbitrary constant.
  const scrollRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    const stored = readSessionListHeight();
    if (stored != null) { setHeight(stored); return; }
    const measured = scrollRef.current?.getBoundingClientRect().height;
    if (measured) setHeight(clampSessionListHeight(measured));
  }, []);
  const resize = usePointerResize({
    axis: 'y',
    value: height ?? SESSION_LIST_MIN_HEIGHT,
    step: RESIZE_STEP,
    clamp: clampSessionListHeight,
    onChange: (next, settled) => {
      setHeight(next);
      if (settled) writeSessionListHeight(next);
    },
  });

  // Put the board on stage AWAY: its kept instance — and whatever runtime it holds, an App
  // preview included — is released, and the person lands in the library. Nothing is
  // deleted; the board is in Recents and opens again from there. Absent where this list
  // mounts without a stage.
  const closeBoard = stage?.closeBoard;
  const closeActive = closeBoard && currentId ? () => {
    onNavigate?.();
    router.push(CANVAS_ROUTE);
    closeBoard({ sessionId: currentId, persistence: hasTenant ? 'server' : 'local' });
  } : null;

  const activeSession = recent.find((session) => session.id === currentId);
  const heldHere = drafts.some(board => board.sessionId === currentId)
    || deviceBoards.some(board => board.sessionId === currentId);
  const activeTitle = entries.find(entry => entry.id === currentId)?.title ?? null;

  // Where a canvas's name is renamed now that the canvas itself no longer carries an
  // editable title — this is the ONE place both the display and the edit live, so it
  // cannot say one name while a stale in-flight edit says another.
  const [titleDraft, setTitleDraft] = useState('');
  // Reload can tear down IndexedDB between blur and commit. Keep this tab's
  // intent only until the replica acknowledges it, scoped to the board and tenant.
  const owner = user ? `${tenant?.id ?? 'none'}:${user.id}` : 'guest';
  const renameKey = `builderforce:create:rename:${owner}:${currentId}`;
  const saveTitle = useCallback((id: string, previous: string, title: string) => {
    const pending = JSON.stringify({ previous, title });
    writeSession(renameKey, pending);
    void updateLocalCreationSession(id, { title })
      .then(() => {
        if (readSession(renameKey) === pending) removeSession(renameKey);
        return readDevice();
      })
      .catch((error: unknown) => void reportStudioFailure('SessionList.rename', error));
  }, [readDevice, renameKey]);

  useEffect(() => {
    if (!currentId || activeTitle == null) return;
    const pending = heldHere ? readSessionJson<{ previous: string; title: string }>(renameKey) : null;
    if (pending && loading) return;
    if (pending?.previous === activeTitle && typeof pending.title === 'string' && pending.title.trim()) {
      setTitleDraft(pending.title);
      saveTitle(currentId, activeTitle, pending.title);
      return;
    }
    // A newer rename from another tab or device takes precedence.
    if (pending) removeSession(renameKey);
    setTitleDraft(activeTitle);
  }, [currentId, activeTitle, heldHere, loading, renameKey, saveTitle]);
  const commitTitle = () => {
    if (!currentId) return;
    const value = titleDraft.trim();
    if (!value) { setTitleDraft(activeTitle ?? ''); return; }
    // A board the device holds is renamed on the device: the header write is journaled, so the
    // server hears it too — one path, offline or not.
    if (value === activeTitle) return;
    if (heldHere && activeTitle != null) {
      saveTitle(currentId, activeTitle, value);
      return;
    }
    if (activeSession && value !== activeSession.title) {
      setRecent((prev) => prev.map((session) => (session.id === currentId ? { ...session, title: value } : session)));
      void creationSessionsApi.update(currentId, { title: value })
        .then(() => invalidateRecentCanvases())
        .catch(() => setTitleDraft(activeSession.title));
    }
  };

  const allEntries: RecentEntry[] = entries.filter((entry) => entry.id !== currentId);

  const scoped = currentProjectId != null;
  // Each bucket gets its own RECENT_LIMIT budget rather than splitting one
  // shared slice of the combined list — a project with more than RECENT_LIMIT
  // unfiled sessions used to be able to crowd every tied one out of the slice
  // before "tied" was ever checked.
  const tiedAll = scoped ? allEntries.filter((entry) => entry.tied) : [];
  const unfiledAll = scoped ? allEntries.filter((entry) => !entry.tied) : allEntries;
  const tied = tiedAll.slice(0, RECENT_LIMIT);
  const unfiled = unfiledAll.slice(0, RECENT_LIMIT);

  const renderEntry = (entry: RecentEntry) => (
    <Link
      key={entry.id}
      href={canvasSessionPath(entry.id)}
      className="nav-item nav-sessions__item"
      onClick={onNavigate}
      // An unclaimed draft is explicitly marked: it lives in this browser
      // only, and saying so is the difference between "I'll get to it" and
      // losing it.
      title={entry.draft ? t('draftHint') : undefined}
    >
      <span className="nav-item-label">{entry.title}</span>
      {entry.draft && <span className="nav-sessions__draft">{t('draft')}</span>}
    </Link>
  );

  return (
    <div className="nav-sessions">
      <div
        ref={scrollRef}
        className="nav-sessions__scroll"
        style={height != null ? ({ '--nav-sessions-height': `${height}px` } as CSSProperties) : undefined}
      >
        {/* Starting a new app lives in the rail's top cluster (`RailTop`); this is the way to the whole library. */}
        <Link href={CANVAS_ROUTE} className="nav-sessions__more" onClick={onNavigate}>
          {t('manage')}
        </Link>

        {activeTitle != null && (
          <>
            <div className="ui-eyebrow nav-sessions__label">
              <span className="nav-sessions__live" aria-hidden="true" />
              {t('active')}
              <span className="nav-sessions__count">(1)</span>
            </div>
            <span className="nav-item active nav-sessions__item" aria-current="page">
              <input
                data-testid="canvas-session-title"
                className="nav-item-label nav-sessions__title-input"
                aria-label={t('renameAria')}
                value={titleDraft}
                onChange={(event) => setTitleDraft(event.target.value)}
                onBlur={commitTitle}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') (event.currentTarget as HTMLInputElement).blur();
                  else if (event.key === 'Escape') setTitleDraft(activeTitle ?? '');
                }}
              />
              <CanvasSyncBadge sessionId={currentId} />
              {closeActive && (
                <button type="button" className="nav-sessions__close" onClick={closeActive} aria-label={t('closeAria')} title={t('closeAria')}>
                  <Icon name="close" size={12} />
                </button>
              )}
            </span>
          </>
        )}

        {scoped ? (
          <>
            {tied.length > 0 && (
              <div className="nav-sessions__recents">
                <div className="ui-eyebrow nav-sessions__label">
                  {t('tiedToProject')}
                  <span className="nav-sessions__count">({tiedAll.length})</span>
                </div>
                <div className="nav-sessions__recent-list">{tied.map(renderEntry)}</div>
              </div>
            )}
            {unfiled.length > 0 && (
              <div className="nav-sessions__recents">
                <div className="ui-eyebrow nav-sessions__label">
                  {tc('unfiled')}
                  <span className="nav-sessions__count">({unfiledAll.length})</span>
                </div>
                <div className="nav-sessions__recent-list">{unfiled.map(renderEntry)}</div>
              </div>
            )}
          </>
        ) : unfiled.length > 0 && (
          <div className="nav-sessions__recents">
            <div className="ui-eyebrow nav-sessions__label">
              {t('recents')}
              <span className="nav-sessions__count">({unfiledAll.length})</span>
            </div>
            <div className="nav-sessions__recent-list">{unfiled.map(renderEntry)}</div>
          </div>
        )}
      </div>

      <div
        className="nav-sessions__resizer"
        role="separator"
        aria-orientation="horizontal"
        aria-label={t('resizeAria')}
        aria-valuenow={height ?? SESSION_LIST_MIN_HEIGHT}
        aria-valuemin={SESSION_LIST_MIN_HEIGHT}
        aria-valuemax={SESSION_LIST_MAX_HEIGHT}
        tabIndex={0}
        {...resize}
      />

    </div>
  );
}

export default SessionList;
