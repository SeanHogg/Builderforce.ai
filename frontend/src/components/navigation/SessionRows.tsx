import { useMemo } from 'react';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { avatarColor } from '@/components/Avatar';
import { Icon } from '@/components/ui/Icon';
import { useOptionalActiveCanvas } from '@/lib/canvas/ActiveCanvasContext';
import { canvasSegmentOf, canvasSessionPath, DEVICE_BOARD_ROUTE } from '@/lib/canvas/canvasHost';
import { IDEA_ROWS } from '@/lib/navPlaces';
import { useOptionalProjectScope } from '@/lib/ProjectScopeContext';
import { NavRow } from './NavRow';
import { OpenSessionRow } from './OpenSessionRow';
import { useBoardRenames } from './useBoardRenames';
import { useLeaveBoardGuard } from './useLeaveBoardGuard';
import { useNewCanvas } from './useNewCanvas';
import { useRecentBoards } from './useRecentBoards';

/** More than this is what "All sessions" is for. */
const SHOWN = 8;

/** The open session first, then the chosen project's, then the rest, each newest first, up to `SHOWN`. */
export function shownSessions<E extends { id: string; tied?: boolean }>(entries: readonly E[], currentId: string | null): E[] {
  const open = entries.filter((entry) => entry.id === currentId);
  const others = entries.filter((entry) => entry.id !== currentId);
  return [...open, ...others.filter((entry) => entry.tied), ...others.filter((entry) => !entry.tied)].slice(0, SHOWN);
}

/** At the far end of a session's row: that it is on this device only, and how many objects stand in it. */
function SessionEnd({ draft, count }: { draft: boolean; count: number | null | undefined }) {
  const t = useTranslations('nav.rail');
  const ts = useTranslations('sessions');
  return (
    <>
      {draft && <span className="nav-item__tag">{ts('draft')}</span>}
      {count != null && <span className="nav-item__end" title={t('objects')} aria-label={t('objectCount', { count })}>{count}</span>}
    </>
  );
}

/**
 * Idea Town's places (`IDEA_ROWS`, the town's buildings too), then the person's own sessions. Each session is its colour dot, its name and how many objects stand
 * in it. The open one is renamed and put away here (`OpenSessionRow`); the others in All sessions.
 */
export function SessionRows({ onNavigate }: { onNavigate?: (() => void) | undefined }) {
  const tn = useTranslations('nav');
  const ts = useTranslations('sessions');
  const pathname = usePathname() || '';
  const projectId = useOptionalProjectScope()?.currentProjectId ?? null;
  const onStage = useOptionalActiveCanvas()?.active?.sessionId ?? null;
  const currentId = pathname === DEVICE_BOARD_ROUTE ? onStage : canvasSegmentOf(pathname);
  const boards = useRecentBoards(projectId, currentId ?? pathname);
  const names = useBoardRenames(boards);
  const { entries, recent } = boards;
  // The library is outside the stage: going there while a turn is building asks first.
  const leaveForLibrary = useLeaveBoardGuard(onNavigate);
  const { newCanvas } = useNewCanvas(onNavigate);
  const objects = useMemo(() => new Map(recent.map((session) => [session.id, session.preview?.objectCount])), [recent]);

  return (
    <>
      {IDEA_ROWS.map(({ id, labelKey, icon, href }) => {
        const label = tn(labelKey);
        return href !== null ? <NavRow key={id} href={href} icon={icon} label={label} active={pathname === href} onNavigate={leaveForLibrary} /> : (
          <button key={id} type="button" className="nav-item flex items-center" onClick={newCanvas} title={label} data-label={label}>
            <span className="nav-item-icon"><Icon source={icon} /></span>
            <span className="nav-item-label">{label}</span>
          </button>
        );
      })}
      {shownSessions(entries, currentId).map(({ id, title, draft }) => {
        const row = {
          dot: avatarColor(id),
          // An unclaimed draft lives in this browser only, and the row says so.
          hint: draft ? ts('draftHint') : undefined,
          end: <SessionEnd draft={draft} count={objects.get(id)} />,
          onNavigate,
        };
        return id === currentId
          ? <OpenSessionRow key={id} id={id} title={title} names={names} {...row} />
          : <NavRow key={id} href={canvasSessionPath(id)} label={names.shownTitle(id, title)} active={false} {...row} />;
      })}
    </>
  );
}
