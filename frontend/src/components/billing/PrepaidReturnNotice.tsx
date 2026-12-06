// No `'use client'`: imported only by client components, so it is already on the client side of the boundary.

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { PREPAID_RETURNS, type PrepaidReturn } from '@/lib/prepaidReturns';
import { useMoneyFormat } from '@/lib/useMoneyFormat';

type Outcome =
  | { kind: 'added'; values: Record<string, string>; entry: PrepaidReturn }
  | { kind: 'cancelled' | 'failed'; entry: PrepaidReturn }
  | null;

/**
 * Where a prepaid checkout lands on Billing: `?credits=<session>` for an AI-credit pack,
 * `?apiBalance=<session>` for an API top-up (and `=cancelled` for either). The registry in
 * `prepaidReturns.ts` names each product's parameter, settling call and copy; this settles the
 * returned session once (the server reads it back from the processor; only the session id is sent),
 * takes the parameter off the address, and announces the result. Renders nothing otherwise.
 */
export function PrepaidReturnNotice() {
  const tCredits = useTranslations('billing.creditPackReturn');
  const tApi = useTranslations('billing.apiTopUpReturn');
  const { formatCredits, formatCents } = useMoneyFormat();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const ran = useRef(false);
  const [outcome, setOutcome] = useState<Outcome>(null);

  useEffect(() => {
    if (ran.current) return;
    const entry = PREPAID_RETURNS.find((candidate) => params.get(candidate.param));
    if (!entry) return;
    const session = params.get(entry.param) as string;
    ran.current = true;
    const settle = async (): Promise<Outcome> => {
      if (session === 'cancelled') return { kind: 'cancelled', entry };
      const completion = await entry.complete(session);
      entry.onSettled?.();
      return { kind: 'added', entry, values: entry.addedValues(completion, { credits: formatCredits, cents: (n) => formatCents(n) }) };
    };
    void settle()
      .then(setOutcome, () => setOutcome({ kind: 'failed', entry }))
      .finally(() => {
        const rest = new URLSearchParams(params.toString());
        rest.delete(entry.param);
        const query = rest.toString();
        router.replace(query ? `${pathname}?${query}` : pathname);
      });
  }, [params, pathname, router, formatCredits, formatCents]);

  if (!outcome) return null;
  const t = outcome.entry.namespace === 'billing.apiTopUpReturn' ? tApi : tCredits;
  const text = outcome.kind === 'added' ? t('added', outcome.values) : t(outcome.kind);
  return (
    <p role={outcome.kind === 'failed' ? 'alert' : 'status'} style={{
      fontSize: 'var(--font-size-body)', margin: '0 0 14px',
      color: outcome.kind === 'failed' ? 'var(--coral-bright)' : 'var(--text-primary)',
    }}>
      {text}
    </p>
  );
}
