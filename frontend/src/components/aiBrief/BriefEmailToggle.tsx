import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useBriefEmailPreference } from './useBriefEmailPreference';
import styles from './aiBrief.module.css';

/**
 * Get the brief by email. Signed in: a switch over the `digests` preference.
 * Guest: an invitation to create an account (the brief is only mailed to accounts).
 * Renders nothing while the session is still being read, so it never flashes the wrong half.
 */
export function BriefEmailToggle() {
  const t = useTranslations('aiBrief');
  const auth = useOptionalAuth();
  const signedIn = !!auth?.isAuthenticated;
  const ready = auth?.authReady ?? true;
  const pref = useBriefEmailPreference(signedIn);

  if (!ready) return null;

  if (!signedIn) {
    return (
      <section className={styles.card} aria-labelledby="brief-email-heading">
        <div className={styles.emailRow}>
          <div className={styles.emailText}>
            <span id="brief-email-heading" className={styles.emailTitle}>{t('email.title')}</span>
            <span className={styles.muted}>{t('email.guestPrompt')}</span>
          </div>
          <Link href="/register" className={styles.primaryLink}>{t('email.createAccount')}</Link>
        </div>
      </section>
    );
  }

  const checked = !!pref.subscribed;
  return (
    <section className={styles.card} aria-labelledby="brief-email-heading">
      <div className={styles.emailRow}>
        <div className={styles.emailText}>
          <span id="brief-email-heading" className={styles.emailTitle}>{t('email.title')}</span>
          <span className={styles.muted}>{pref.unsubscribedAll ? t('email.unsubscribedAll') : t('email.help')}</span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          aria-labelledby="brief-email-heading"
          disabled={pref.subscribed === null || pref.busy}
          onClick={pref.toggle}
          className={styles.switch}
        >
          {checked ? t('email.on') : t('email.off')}
        </button>
      </div>
      {pref.failed && <p role="alert" className={styles.error}>{t('email.error')}</p>}
    </section>
  );
}
