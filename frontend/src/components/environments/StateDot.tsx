import type { ServiceTone } from '@/lib/environments/serviceDisplay';
import styles from './environments.module.css';

const TONE_CLASS: Record<ServiceTone, string> = {
  ok: styles.dot_ok!,
  bad: styles.dot_bad!,
  warn: styles.dot_warn!,
  off: styles.dot_off!,
  run: styles.dot_run!,
};

/** A service's state as a coloured dot — decorative: the state word always sits beside it. */
export function StateDot({ tone }: { tone: ServiceTone }) {
  return <span className={`${styles.dot} ${TONE_CLASS[tone]}`} aria-hidden />;
}
