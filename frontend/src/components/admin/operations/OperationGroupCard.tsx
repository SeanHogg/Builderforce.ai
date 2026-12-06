/** One card per operation group: heading, a Run-group button and its operations. */
import { useTranslations } from 'next-intl';
import OperationRow from './OperationRow';
import type { OperationGroup, OperationView } from './operationsClient';
import type { RunProgress } from './useOperationRunner';

interface Props {
  group: OperationGroup;
  operations: readonly OperationView[];
  progress: Record<string, RunProgress>;
  busy: boolean;
  onRunGroup: (group: OperationGroup, operations: readonly OperationView[]) => void;
  onRun: (op: OperationView) => void;
  onToggle: (op: OperationView, enabled: boolean) => void;
}

export default function OperationGroupCard({ group, operations, progress, busy, onRunGroup, onRun, onToggle }: Props) {
  const t = useTranslations('admin.operations');
  const runnable = operations.some((op) => op.available && op.enabled);
  return (
    <section className="health-card" style={{ padding: 16, marginBottom: 16 }} aria-label={t(`group.${group}`)}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ minWidth: 0 }}>
          <h3 className="ui-text-body" style={{ margin: 0, fontWeight: 700, color: 'var(--text-strong)' }}>{t(`group.${group}`)}</h3>
          <p className="text-muted ui-text-small" style={{ margin: '2px 0 0' }}>{t(`groupHint.${group}`)}</p>
        </div>
        <button
          type="button"
          className="btn-ghost"
          disabled={busy || !runnable}
          onClick={() => onRunGroup(group, operations)}
        >
          {t('runGroup')}
        </button>
      </div>
      <div style={{ marginTop: 8 }}>
        {operations.map((op) => (
          <OperationRow key={op.key} op={op} progress={progress[op.key]} busy={busy} onRun={onRun} onToggle={onToggle} />
        ))}
      </div>
    </section>
  );
}
