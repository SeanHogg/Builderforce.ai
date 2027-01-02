import { useCallback, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useConfirm } from '@/components/ConfirmProvider';
import { useToast } from '@/components/ToastProvider';
import { Button, Icon } from '@/components/ui';
import { usePermission, type Capability } from '@/lib/rbac';
import { BULK_CAPABILITIES, type BulkEntityKey } from './descriptor';
import type { CollectionDescriptor } from './descriptor';
import type { CollectionSelection } from './useCollectionSelection';
import { BULK_MAX, type BulkResult } from './collectionTypes';
import { MergeTargetPanel } from './MergeTargetPanel';

/**
 * CollectionBulkBar — the ONE bulk-action bar over every Collection
 * (PRD 47 §3.1, mined from creation-sessions/SessionBulkBar). Self-gating: it
 * renders NOTHING when `descriptor.entity` is null (read-only catalog) or the
 * selection is empty. Each action is shown only when the entity's capability
 * row lists it AND `usePermission(permission)` passes; when the entity
 * supports it but the viewer's role does not, the action renders DISABLED WITH
 * REASON (the RoleGate convention) — never hidden.
 *
 *  - Archive has no confirm; the toast of `useBulkAction` offers Undo (a Restore
 *    call). When the view shows archived items, Archive becomes Restore.
 *  - Delete is `useConfirm({ destructive: true })` with the count + first three
 *    labels.
 *  - Merge needs ≥ 2 selected and opens the MergeTargetPanel slide-out.
 *  - Of more than the entity takes at once (`bulkMax`, `mergeMax`) the first ones are
 *    taken, and the bar says so.
 */
export interface CollectionBulkBarProps<Row> {
  descriptor: CollectionDescriptor<Row>;
  selection: CollectionSelection;
  rows: Row[];
  total: number;
  pageSize: number;
  /** The ids of the current page (for the "select all matching" banner). */
  pageIds: string[];
  /** Fetch ALL matching ids (one request, ids only) for select-all-matching. */
  fetchAllIds: () => Promise<string[]>;
  archived: 'exclude' | 'only' | 'all';
  onRefetch: () => void;
  onBulk: (o: {
    action: 'delete' | 'archive' | 'restore' | 'merge';
    ids: string[];
    targetId?: string;
    dryRun?: boolean;
  }) => Promise<BulkResult | null>;
}

const barStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  flexWrap: 'wrap',
  padding: '8px 12px',
  borderBottom: '1px solid var(--border-subtle)',
  background: 'var(--bg-elevated)',
  flexShrink: 0,
};

const countStyle: React.CSSProperties = {
  fontSize: 'var(--font-size-small)',
  fontWeight: 600,
  color: 'var(--text-primary)',
};

const bannerStyle: React.CSSProperties = {
  fontSize: 'var(--font-size-small)',
  color: 'var(--text-secondary)',
};

const hintStyle: React.CSSProperties = {
  fontSize: 'var(--font-size-small)',
  color: 'var(--text-muted)',
  fontStyle: 'italic',
};

export function CollectionBulkBar<Row>(props: CollectionBulkBarProps<Row>) {
  const entity: BulkEntityKey | null = props.descriptor.entity;
  // Self-gating: read-only catalog or empty selection → render nothing. The
  // body owns every hook, so they always run unconditionally (rules-of-hooks).
  if (entity == null || props.selection.count === 0) return null;
  return <CollectionBulkBarBody {...props} entity={entity} />;
}

function CollectionBulkBarBody<Row>({
  descriptor,
  entity,
  selection,
  rows,
  total,
  pageSize,
  pageIds,
  fetchAllIds,
  archived,
  onBulk,
}: CollectionBulkBarProps<Row> & { entity: BulkEntityKey }) {
  const t = useTranslations('common.collection');
  const tCommon = useTranslations('common');
  const confirm = useConfirm();
  const toast = useToast();
  const [mergeOpen, setMergeOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const cap = BULK_CAPABILITIES[entity];
  const { allowed: roleAllows, required } = usePermission((cap.permission ?? 'collections.manage') as Capability);
  const allowed = cap.permission === null || roleAllows;
  const ids = useMemo(() => [...selection.selected], [selection.selected]);
  const mergeMax = cap.mergeMax ?? BULK_MAX;
  const mergeIds = useMemo(() => ids.slice(0, mergeMax), [ids, mergeMax]);
  // Stable identity: MergeTargetPanel re-runs its dry-run preview whenever
  // this callback changes, so an inline arrow would re-request every render.
  const previewMerge = useCallback(
    (targetId: string) =>
      onBulk({ action: 'merge', ids: mergeIds, targetId, dryRun: true }).then((r) => r?.preview ?? null),
    [onBulk, mergeIds],
  );
  const pageState = selection.pageState(pageIds);
  const wholePageSelected = pageState === 'all' && pageIds.length > 0;
  const canSelectAllMatching = wholePageSelected && total > pageSize;
  const selectAllCapped = total > BULK_MAX;

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await work();
    } finally {
      setBusy(false);
    }
  };

  const labelFor = (id: string): string => {
    const row = rows.find((r) => descriptor.rowId(r) === id);
    return row ? descriptor.label(row) : id;
  };

  // The first ones, as many as one request takes; says so when more are selected.
  const firstOf = (max: number): string[] => {
    if (ids.length > max) toast.info(t('selectAllCapped', { total: ids.length, max }));
    return ids.slice(0, max);
  };
  const bulkMax = cap.bulkMax ?? BULK_MAX;

  const doDelete = async () => {
    const gone = firstOf(bulkMax);
    const preview = gone.slice(0, 3).map(labelFor).join(', ');
    const approved = await confirm({
      title: t('deleteConfirmTitle'),
      message: t('deleteConfirmMessage', { count: gone.length, labels: preview }),
      destructive: true,
    });
    if (approved) await run(() => onBulk({ action: 'delete', ids: gone }));
  };

  const doArchive = () => run(() => onBulk({ action: archived === 'only' ? 'restore' : 'archive', ids: firstOf(bulkMax) }));

  const selectAllMatching = async () => {
    const all = await fetchAllIds();
    selection.selectAllMatching(all);
    if (selectAllCapped) {
      toast.info(t('selectAllCapped', { total, max: BULK_MAX }));
    }
  };

  // Disabled-with-reason helper: an action the entity supports but the role
  // does not is DISABLED (with a role hint), never hidden.
  const renderAction = (
    action: 'delete' | 'archive' | 'restore' | 'merge',
    node: React.ReactNode,
  ): React.ReactNode => {
    if (!cap.actions.includes(action)) return null;
    if (!allowed) {
      return (
        <span key={action} title={tCommon('requiresRoleHint', { role: required })} aria-disabled style={{ opacity: 0.55, cursor: 'not-allowed', display: 'inline-flex' }}>
          {node}
        </span>
      );
    }
    return node;
  };

  const openMerge = () => {
    if (ids.length === 2 && archived !== 'only' && descriptor.mergeTwo?.(ids[0]!, ids[1]!)) selection.clear();
    else {
      firstOf(mergeMax);
      setMergeOpen(true);
    }
  };
  const showRestore = archived === 'only';

  return (
    <div style={barStyle} role="toolbar" aria-label={t('bulkLabel')} data-testid="collection-bulk-bar">
      <strong style={countStyle}>{t('selected', { count: ids.length })}</strong>

      {canSelectAllMatching && (
        <span style={bannerStyle}>
          {selectAllCapped
            ? t('selectAllCapped', { total, max: BULK_MAX })
            : t('selectAllMatching', { total })}
          {!selectAllCapped && (
            <button
              type="button"
              onClick={() => void selectAllMatching()}
              style={{ all: 'unset', cursor: 'pointer', color: 'var(--coral-bright)', marginLeft: 6, minHeight: 40 }}
            >
              {t('selectAllButton')}
            </button>
          )}
        </span>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        {renderAction('merge', (
          <Button type="button" variant="secondary" size="sm" disabled={busy || ids.length < 2} onClick={openMerge}>
            <Icon name="workflow" size={16} /> {t('merge')}
          </Button>
        ))}
        {renderAction(showRestore ? 'restore' : 'archive', (
          <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => void doArchive()}>
            <Icon name="archive" size={16} /> {showRestore ? t('restore') : t('archive')}
          </Button>
        ))}
        {renderAction('delete', (
          <Button type="button" variant="danger" size="sm" disabled={busy} onClick={() => void doDelete()}>
            <Icon name="trash" size={16} /> {t('delete')}
          </Button>
        ))}
        <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={selection.clear}>
          <Icon name="close" size={16} /> {t('clear')}
        </Button>
        {!allowed && <span style={hintStyle}>{tCommon('requiresRoleHint', { role: required })}</span>}
      </div>

      {mergeOpen && (
        <MergeTargetPanel
          descriptor={descriptor}
          selectedIds={mergeIds}
          rows={rows}
          busy={busy}
          onClose={() => setMergeOpen(false)}
          onPreview={previewMerge}
          onApply={(targetId) =>
            run(async () => {
              await onBulk({ action: 'merge', ids: mergeIds, targetId });
              setMergeOpen(false);
            })
          }
        />
      )}
    </div>
  );
}
