/** The run's loss curve: the last 60 points, scaled to the highest loss seen. */
import { useStudioT } from '../../host/ModelStudioHost';
import type { TrainingStep } from '../../engine/protocol';

const VISIBLE_POINTS = 60;

export function LossCurve({ history }: { history: TrainingStep[] }) {
  const t = useStudioT('aiTraining');
  if (history.length === 0) return null;
  const maxLoss = Math.max(...history.map((s) => s.loss));
  return (
    <div>
      <div className="text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
        {t('lossCurve', { loss: history[history.length - 1]?.loss.toFixed(4) ?? '' })}
      </div>
      <div className="rounded p-2 h-20 flex items-end gap-px overflow-hidden" style={{ background: 'var(--surface-sunken)' }}>
        {history.slice(-VISIBLE_POINTS).map((s, i) => (
          <div
            key={i}
            className="flex-1 min-w-0 rounded-sm"
            style={{ background: 'var(--accent)', height: `${Math.max(4, (s.loss / (maxLoss || 1)) * 100)}%` }}
            title={t('lossBarTitle', { epoch: s.epoch, step: s.step, loss: s.loss.toFixed(4) })}
          />
        ))}
      </div>
    </div>
  );
}
