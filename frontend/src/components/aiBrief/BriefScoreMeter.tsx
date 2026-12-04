import styles from './aiBrief.module.css';

/** The 0–5 scale novelty and relevance are scored on (the contract's assessment range). */
const SCALE = 5;

/**
 * A labelled 0–5 score as an accessible meter: the number is in the text and in
 * `aria-valuenow`, the bar is only a second encoding of it.
 */
export function BriefScoreMeter({ label, value, valueText }: { label: string; value: number; valueText: string }) {
  const clamped = Math.min(SCALE, Math.max(0, value));
  return (
    <div className={styles.meter}>
      <span className={styles.meterLabel}>{label}</span>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={SCALE}
        aria-valuenow={clamped}
        aria-valuetext={valueText}
        className={styles.meterTrack}
      >
        <div className={styles.meterFill} style={{ width: `${(clamped / SCALE) * 100}%` }} />
      </div>
      <span className={styles.meterValue}>{valueText}</span>
    </div>
  );
}
