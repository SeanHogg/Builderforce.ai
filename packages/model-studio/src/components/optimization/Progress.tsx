import { useStudioT } from '../../host/ModelStudioHost';
import { phases, type Phase } from '../../engine/optimization';

export function Progress({ phase, local }: { phase: Phase; local?: boolean }) {
  const t = useStudioT('modelStudio.optimize');
  const browser = useStudioT('modelStudio.container');
  const index = phases.indexOf(phase);
  return (
    <ol aria-label={t('steps')} style={{ display: 'flex', gap: 6, margin: 0, padding: 0, listStyle: 'none', flexWrap: 'wrap' }}>
      {phases.map((id, i) => (
        <li key={id} aria-current={index === i ? 'step' : undefined} style={{
          flex: '1 1 82px', paddingBlock: 8, fontSize: '0.76rem', fontWeight: index === i ? 650 : 450,
          color: index === i ? 'var(--text-primary)' : 'var(--text-secondary)',
          borderTop: '3px solid ' + (i <= index ? 'var(--coral-bright)' : 'var(--border-subtle)'),
        }}>{i < index ? '✓' : i + 1} · {local && id === 'run' ? browser('train') : t(id)}</li>
      ))}
    </ol>
  );
}
