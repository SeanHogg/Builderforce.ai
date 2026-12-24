// The directive is REQUIRED here, not incidental to `PhoneConsole`. These cards
// are mounted from canvas surfaces and embedded apps as well as from the console,
// and several of those hosts are server components — a card that relies on an
// ancestor having already opened the client boundary cannot be dropped into one
// of them without an edit, which is the reuse contract this component is built to.
import { PhoneLog } from './PhoneLog';
import { useLocale, useTranslations } from 'next-intl';
import { formatCents } from '@/lib/canvasMoney';
import { fetchPhoneCalls } from '@/lib/phoneApi';

const load = () => fetchPhoneCalls(50);

/** Statuses this surface has words for — see the note in {@link SmsLogList}. */
const KNOWN_STATUS = new Set(['completed', 'busy', 'no-answer', 'failed', 'canceled', 'ringing']);

/**
 * Calls in and out, with what each one cost.
 *
 * The unanswered ones are here too. "We rang them three times and nobody picked
 * up" is frequently the answer somebody came to this log for, and a list that
 * only showed connected calls would make those attempts look like they never
 * happened.
 */
export function CallLogList() {
  const t = useTranslations('phone');
  const locale = useLocale();
  const minutes = (seconds: number) => Math.max(1, Math.ceil(seconds / 60));

  return (
    <PhoneLog section="calls" load={load}
      label={(row) => KNOWN_STATUS.has(row.status) ? t(`calls.status.${row.status}`) : row.status}
      meta={(row) => <>
        {row.durationSeconds > 0 && `${t('calls.minutes', { count: minutes(row.durationSeconds) })} · `}
        {row.costCents > 0 && `${formatCents(row.costCents, { locale })} · `}
      </>}
    />
  );
}
