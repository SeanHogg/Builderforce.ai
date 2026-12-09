import { useEffect, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import type { SyncConflict } from '@builderforce/local-first';
import { Button } from '@/components/ui';
import { Icon } from '@/components/ui/Icon';
import { reportLocalFirstFailure } from '@/lib/localFirst/reportLocalFirstFailure';
import type { ConflictChoice } from '@/domains/canvas/infrastructure/localFirst/boardConflicts';
import { conflictTitle, diffConflict, originOf, reasonKeyOf, whenOf } from './boardConflictView';

/** Who can be named as the author of the other value: the board's members, as the roster knows them. */
export interface ConflictMember {
  userId: string;
  displayName: string | null;
}

export interface BoardConflictsCardProps {
  /** The board's open conflicts, read once by the Brain surface that hosts this card (`BrainSurfaceViewProvider`). */
  conflicts: readonly SyncConflict[];
  resolve: (conflictId: string, choice: ConflictChoice) => Promise<void>;
  members?: readonly ConflictMember[];
}

/** At or under this width the card starts collapsed to its header and count. */
const NARROW_QUERY = '(max-width: 480px)';

const cardStyle = {
  margin: 'var(--space-2)', padding: 'var(--space-2)', borderRadius: 'var(--radius-md)',
  border: '1px solid var(--warning)', background: 'var(--bg-elevated)', color: 'var(--text-primary)',
  display: 'flex', flexDirection: 'column', gap: 'var(--space-2)', minWidth: 0, maxWidth: '100%',
} as const;

const rowStyle = {
  padding: 'var(--space-2)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)',
  background: 'var(--bg-surface)', display: 'flex', flexDirection: 'column', gap: 'var(--space-1)', minWidth: 0,
} as const;

/** One value of the diff: who it is, then the (cut) value, wrapping instead of widening the dock. */
function Side({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ minWidth: 0, flex: '1 1 140px' }}>
      <div className="ui-text-small" style={{ color: 'var(--text-secondary)' }}>{label}</div>
      <div style={{ overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>{value}</div>
    </div>
  );
}

function ConflictDetails({ conflict, members }: { conflict: SyncConflict; members: readonly ConflictMember[] }) {
  const t = useTranslations('creationCanvas.conflicts');
  const format = useFormatter();
  const diff = diffConflict(conflict);
  const origin = originOf(conflict);
  const named = origin.kind === 'originCollaborator' && origin.actorId
    ? members.find((member) => member.userId === origin.actorId)?.displayName?.trim()
    : undefined;
  const who = named || t(origin.kind);
  const when = new Date(whenOf(conflict));
  return (
    <div className="ui-text-small" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)', paddingTop: 'var(--space-1)', borderTop: '1px solid var(--border-subtle)' }}>
      <span style={{ color: 'var(--text-secondary)' }}>
        {t('origin', { who })}
        {Number.isNaN(when.getTime()) ? '' : ` · ${format.dateTime(when, { dateStyle: 'medium', timeStyle: 'short' })}`}
      </span>
      {diff.length === 0
        ? <span style={{ color: 'var(--text-secondary)' }}>{t('noFieldDiffers')}</span>
        : diff.map((field) => (
          <div key={field.field} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <strong style={{ overflowWrap: 'anywhere' }}>{t(`fields.${field.field}`)}</strong>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
              <Side label={t('yours')} value={field.mine || t('empty')} />
              <Side label={t('theirs')} value={field.theirs || t('empty')} />
            </div>
          </div>
        ))}
    </div>
  );
}

/**
 * Two writers edited the SAME object — ONE card in the Brain conversation (never an overlay over it, and
 * no second notice): a count in its header, then each conflicted object by its real name with the real
 * reason, an info toggle that opens what differs ("Yours" against "Theirs"), and the settlements. The
 * person's own value stays on the board until they choose; the other value is kept, never dropped. An
 * edit against a deletion offers to keep the edit as a copy. On a narrow screen it starts collapsed to
 * its header and count; tapping the header opens it.
 */
export function BoardConflictsCard({ conflicts, resolve, members = [] }: BoardConflictsCardProps) {
  const t = useTranslations('creationCanvas.conflicts');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    if (window.matchMedia(NARROW_QUERY).matches) setCollapsed(true);
  }, []);
  if (conflicts.length === 0) return null;

  const settle = (id: string, choice: ConflictChoice) => {
    setBusyId(id);
    void resolve(id, choice)
      .catch((error: unknown) => reportLocalFirstFailure('BoardConflictsCard.resolve', error))
      .finally(() => setBusyId(null));
  };
  const count = t('notice', { count: conflicts.length });

  return (
    <section style={cardStyle} aria-label={count} data-testid="board-conflicts-card" data-collapsed={collapsed}>
      <button
        type="button"
        aria-expanded={!collapsed}
        aria-label={collapsed ? t('expandCard') : t('collapseCard')}
        onClick={() => setCollapsed(!collapsed)}
        style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', border: 'none', background: 'transparent', color: 'var(--text-primary)', cursor: 'pointer', padding: 0, textAlign: 'left', minHeight: 28 }}
      >
        <Icon source={collapsed ? 'chevron-right' : 'chevron-down'} size={16} />
        <strong style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{count}</strong>
      </button>
      {!collapsed && <>
        <span className="ui-text-small" style={{ color: 'var(--text-secondary)' }}>{t('hint')}</span>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 'var(--space-2)', maxHeight: '40vh', overflowY: 'auto' }}>
          {conflicts.map((conflict) => {
            const expanded = openId === conflict.id;
            const deleted = conflict.reason === 'edit_vs_remote_delete';
            const toggleLabel = expanded ? t('hideDetails') : t('showDetails');
            return (
              <li key={conflict.id} style={rowStyle}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 'var(--space-2)', minWidth: 0 }}>
                  <strong style={{ flex: '1 1 auto', minWidth: 0, overflowWrap: 'anywhere' }}>{conflictTitle(conflict, t('object'))}</strong>
                  <button
                    type="button"
                    aria-expanded={expanded}
                    aria-label={toggleLabel}
                    title={toggleLabel}
                    onClick={() => setOpenId(expanded ? null : conflict.id)}
                    style={{ flex: '0 0 auto', minWidth: 28, minHeight: 28, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', border: 'none', background: 'transparent', color: 'var(--text-secondary)', cursor: 'pointer' }}
                  >
                    <Icon source="info" size={16} />
                  </button>
                </div>
                <span className="ui-text-small" style={{ color: 'var(--text-secondary)' }}>{t(reasonKeyOf(conflict))}</span>
                {expanded && <ConflictDetails conflict={conflict} members={members} />}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
                  {deleted ? (
                    <>
                      <Button size="sm" variant="primary" disabled={busyId === conflict.id} onClick={() => settle(conflict.id, 'restore-copy')}>{t('restoreCopy')}</Button>
                      <Button size="sm" variant="secondary" disabled={busyId === conflict.id} onClick={() => settle(conflict.id, 'theirs')}>{t('keepTheirs')}</Button>
                    </>
                  ) : (
                    <>
                      <Button size="sm" variant="primary" disabled={busyId === conflict.id} onClick={() => settle(conflict.id, 'mine')}>{t('keepMine')}</Button>
                      <Button size="sm" variant="secondary" disabled={busyId === conflict.id} onClick={() => settle(conflict.id, 'theirs')}>{t('keepTheirs')}</Button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </>}
    </section>
  );
}
