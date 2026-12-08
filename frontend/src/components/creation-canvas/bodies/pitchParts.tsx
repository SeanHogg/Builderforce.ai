import { useTranslations } from 'next-intl';
import styles from '../styles/pitch.module.css';
import { useFormat } from '@/i18n/useFormat';
import { PITCH_FUNDING_CAP_USD, PITCH_MAX_SCORE, type PitchLabelled } from '@/lib/pitchCompetition';

/**
 * The pitch cards.
 *
 * Every one of them answers the only question that matters before the room:
 * "am I ready, and what is the next thing that would cost me the win". The
 * verdict leads — runtime against the limit, weighted readiness, rehearsal
 * coverage, whether the entry can actually be submitted — and the detail follows
 * it. Nothing here decides a rule; `pitchCompetition.ts` does, and these read it.
 */
/**
 * How a pitch row reads, in one place for the card and the inspector. A preset row is product copy and translates (a rule's
 * figure, such as the funding cap, is passed in, formatted for the locale); a renamed row is the author's own words and is
 * shown exactly as they typed it.
 */
export function usePitchLabel(): (item: PitchLabelled) => string {
  const t = useTranslations('creationCanvas.pitch');
  const fmt = useFormat();
  return (item) => (item.labelKey && t.has(item.labelKey) ? t(item.labelKey, { amount: fmt.currency(PITCH_FUNDING_CAP_USD, 'USD', { notation: 'compact' }) }) : item.label);
}

export function PitchLabel({ item }: { item: PitchLabelled }) {
  return <>{usePitchLabel()(item)}</>;
}

export function PitchScoreRow({ score }: { score: number }) {
  return <span className={styles.pitchScore} aria-hidden>
    {Array.from({ length: PITCH_MAX_SCORE }, (_, index) => <i key={index} data-filled={index < score ? 'true' : 'false'} />)}
  </span>;
}
