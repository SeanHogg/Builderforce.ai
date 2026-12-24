// The directive is REQUIRED here, not incidental to `PhoneConsole`. These cards
// are mounted from canvas surfaces and embedded apps as well as from the console,
// and several of those hosts are server components — a card that relies on an
// ancestor having already opened the client boundary cannot be dropped into one
// of them without an edit, which is the reuse contract this component is built to.
import { PhoneLog } from './PhoneLog';
import { useTranslations } from 'next-intl';
import { fetchPhoneMessages } from '@/lib/phoneApi';

const load = () => fetchPhoneMessages(50);

/**
 * The statuses this surface has words for. next-intl THROWS on a missing key, so a
 * status the server grows tomorrow must not reach `t()` — it falls through to the
 * raw value, which is ugly and legible, rather than blanking the whole card.
 */
const KNOWN_STATUS = new Set(['queued', 'sent', 'delivered', 'bounced', 'failed']);

/**
 * Messages, both directions, newest first.
 *
 * One list rather than a sent list and a received list: a conversation read as
 * two separate columns is not a conversation, and the question somebody actually
 * has ("what has this number been saying?") is answered only by the merged view.
 *
 * A `bounced` row is shown with its status rather than filtered out — a message
 * that failed to deliver is the single most important row in the log, and hiding
 * it is how a workspace concludes the platform never sent it.
 */
export function SmsLogList() {
  const t = useTranslations('phone');
  return (
    <PhoneLog section="messages" load={load}
      label={(row) => row.body}
      meta={(row) => <>
        {KNOWN_STATUS.has(row.status) ? t(`messages.status.${row.status}`) : row.status}
        {' · '}
      </>}
    />
  );
}
