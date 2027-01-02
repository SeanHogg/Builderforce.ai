import { useTranslations } from 'next-intl';
import { METHOD_STAGES } from '@/lib/methodology';
import type { Stage } from '@/lib/navGroups';
import styles from './StageHeaderSwitcher.module.css';

/**
 * The founder's journey — Idea / Make / Run / Measure / Reach — as the panel header's
 * own control (PRD: "Idea to Real"). Published by a page via
 * `chrome.stage` + `usePublishStageSelect` (see `lib/referenceChrome.tsx`) and
 * rendered in the head of its panel (`usePlaceView`), so it lives in `components/shell/` rather than
 * `components/dashboard/`: any destination that names a stage gets the same
 * control, not just the dashboard that happens to be the first.
 *
 * `activeStage` is which stage's menu the rail is showing (a click here
 * changes it); `currentStage` is the tenant's actual journey position — the
 * two differ the moment somebody browses a stage they have not reached yet.
 */
export function StageHeaderSwitcher({ activeStage, currentStage, onSelect, compact = false, phoneOnly = false }: {
  activeStage: Stage;
  currentStage?: Stage | null;
  onSelect: (stage: Stage) => void;
  /** The top bar's flat variant: ≤1100px only the active stage keeps its label, ≤640px it is hidden. */
  compact?: boolean;
  /**
   * Drawn only at ≤640px, by CSS on a wrapper. The top bar's arc (`compact`) is hidden at that
   * width, so exactly one `journey` nav is visible at any width: the panel header's carries the
   * phone, the top bar's carries everything wider.
   */
  phoneOnly?: boolean;
}) {
  const t = useTranslations('nav');
  const nav = (
    <nav className={styles.rail} data-compact={compact || undefined} aria-label={t('journey.label')}>
      {METHOD_STAGES.map((stage) => (
        <button
          key={stage}
          type="button"
          className={styles.cell}
          data-stage={stage}
          data-active={activeStage === stage}
          aria-current={currentStage === stage ? 'step' : undefined}
          onClick={() => onSelect(stage)}
        >
          <span className={styles.dot} aria-hidden="true" />
          <span className={styles.label}>{t(`stage.${stage}`)}</span>
        </button>
      ))}
    </nav>
  );
  return phoneOnly ? <div className={styles.phoneOnly} data-phone-only="true">{nav}</div> : nav;
}
