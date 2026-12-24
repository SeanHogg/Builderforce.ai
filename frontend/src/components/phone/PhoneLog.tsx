import { useTranslations } from 'next-intl';
import { useFormat } from '@/i18n/useFormat';
import { usePhone } from '@/lib/usePhone';
import { useLogFeed } from './useLogFeed';
import styles from './phone.module.css';

interface PhoneRow {
  id: React.Key;
  direction: string;
  counterparty: string;
  occurredAt: Parameters<ReturnType<typeof useFormat>['dateTime']>[0];
}

export function PhoneLog<T extends PhoneRow>({ section, load, label, meta }: {
  section: 'calls' | 'messages';
  load: () => Promise<T[]>;
  label: (row: T) => React.ReactNode;
  meta: (row: T) => React.ReactNode;
}) {
  const t = useTranslations('phone');
  const fmt = useFormat();
  const { overview } = usePhone();
  const { rows, error } = useLogFeed<T>(load);

  if (!overview) return null;

  return (
    <section className={styles.card} aria-labelledby={`phone-${section}-heading`}>
      <h3 id={`phone-${section}-heading`} className={styles.cardTitle}>{t(`${section}.title`)}</h3>

      {rows.length === 0 && !error ? (
        <p className={styles.empty}>{t(`${section}.empty`)}</p>
      ) : (
        <div className={styles.scroller}>
          {rows.map((row) => (
            <div key={row.id} className={styles.logRow}>
              <span className={styles.logLabel}>
                <span className={row.direction === 'inbound' ? styles.logIn : styles.logOut}>
                  {row.direction === 'inbound' ? t(`${section}.from`, { number: row.counterparty }) : t(`${section}.to`, { number: row.counterparty })}
                </span>
                {' — '}
                {label(row)}
              </span>
              <span className={styles.logMeta}>
                {meta(row)}{fmt.dateTime(row.occurredAt)}
              </span>
            </div>
          ))}
        </div>
      )}

      {error && <p className={styles.error} role="alert">{error}</p>}
    </section>
  );
}
