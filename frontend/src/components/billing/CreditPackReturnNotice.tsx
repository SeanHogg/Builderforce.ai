// No `'use client'`: imported only by client components, so it is already on the client side of the boundary.

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { completeCreditPack } from '@/lib/creditPacks';
import { useMoneyFormat } from '@/lib/useMoneyFormat';

type Outcome = { kind: 'added'; credited: number } | { kind: 'cancelled' } | { kind: 'failed' } | null;

/**
 * Where a credit-pack checkout lands (`/billing?credits=<session>` or `?credits=cancelled`, set by
 * `creditPackProduct.returnUrls`). A returned session is settled once against `/api/credits/packs/complete`
 * (the server reads it back from the processor; this sends only the session id), the parameter is taken
 * off the address, and the result is announced. Renders nothing when there is no return to settle.
 */
export function CreditPackReturnNotice() {
  const t = useTranslations('billing.creditPackReturn');
  const { formatCredits } = useMoneyFormat();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const ran = useRef(false);
  const [outcome, setOutcome] = useState<Outcome>(null);

  useEffect(() => {
    const session = params.get('credits');
    if (!session || ran.current) return;
    ran.current = true;
    const settle = async (): Promise<Outcome> => {
      if (session === 'cancelled') return { kind: 'cancelled' };
      const completion = await completeCreditPack(session);
      return { kind: 'added', credited: completion.credited };
    };
    void settle()
      .then(setOutcome, () => setOutcome({ kind: 'failed' }))
      .finally(() => {
        const rest = new URLSearchParams(params.toString());
        rest.delete('credits');
        const query = rest.toString();
        router.replace(query ? `${pathname}?${query}` : pathname);
      });
  }, [params, pathname, router]);

  if (!outcome) return null;
  const text = outcome.kind === 'added'
    ? t('added', { credits: formatCredits(outcome.credited) })
    : t(outcome.kind);
  return (
    <p role={outcome.kind === 'failed' ? 'alert' : 'status'} style={{
      fontSize: 'var(--font-size-body)', margin: '0 0 14px',
      color: outcome.kind === 'failed' ? 'var(--coral-bright)' : 'var(--text-primary)',
    }}>
      {text}
    </p>
  );
}
