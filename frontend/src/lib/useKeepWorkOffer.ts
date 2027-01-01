import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { registerHref } from '@/lib/auth';
import { useReturnPath, type ReturnPath } from '@/lib/useReturnPath';
import { listLocalCreationSessions, reportStudioFailure } from '@/lib/pendingWork';

export interface KeepWorkOffer {
  /** This browser holds a board nobody has an account for. */
  keeping: boolean;
  /** The offer's words, under `common`. */
  labelKey: 'keepYourWork' | 'getStarted';
  /** Registering leads back to the page it was offered on. */
  href: string;
  /** For the link (`useReturnPath`). */
  press: ReturnPath['press'];
}

/**
 * What a signed-out visitor is offered in the product: to keep the work this browser holds, or to get started while it holds none.
 * Nothing is read while it is not `offered` (a marketing page).
 */
export function useKeepWorkOffer(offered = true): KeepWorkOffer {
  const pathname = usePathname() || '';
  const { path, press } = useReturnPath();
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!offered) return undefined;
    let cancelled = false;
    void Promise.resolve(listLocalCreationSessions())
      .then((sessions) => { if (!cancelled) setHeld(sessions.length > 0); })
      .catch((error: unknown) => void reportStudioFailure('keepWorkOffer.localWork', error));
    return () => { cancelled = true; };
  }, [offered, pathname]);
  const keeping = offered && held;
  return { keeping, labelKey: keeping ? 'keepYourWork' : 'getStarted', href: registerHref(path), press };
}
