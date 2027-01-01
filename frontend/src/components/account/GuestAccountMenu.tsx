import Link from 'next/link';
import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { signInHref } from '@/lib/auth';
import { useCart } from '@/lib/CartContext';
import { useKeepWorkOffer } from '@/lib/useKeepWorkOffer';
import { useReturnPath } from '@/lib/useReturnPath';
import { AccountAppearance } from './AccountAppearance';
import { AccountMenuRowBody, AccountMenuShell } from './AccountMenuShell';
import { AccountPlaces } from './AccountPlaces';

/** Keeping what was made here, and the cart while it holds something. Read only once the menu is open. */
function GuestRows({ close }: { close: () => void }) {
  const t = useTranslations('accountMenu');
  const tc = useTranslations('common');
  const offer = useKeepWorkOffer();
  const { count, openCart } = useCart();
  return (
    <>
      <Link href={offer.href} {...offer.press} className="account-menu__row">
        <AccountMenuRowBody row={{ icon: 'folder', label: tc(offer.labelKey) }} />
      </Link>
      {count > 0 && (
        <button type="button" className="account-menu__row" onClick={() => { openCart(); close(); }}>
          <AccountMenuRowBody row={{ icon: 'cart', label: t('cart'), count }} />
        </button>
      )}
    </>
  );
}

type MoreRows = ((close: () => void) => ReactNode) | undefined;

/** Everything the menu of a visitor without an account holds: that they have none, sign-in, what was made here, and the theme. */
function GuestAccountRows({ close, more }: { close: () => void; more: MoreRows }) {
  const t = useTranslations('accountMenu');
  const ts = useTranslations('sessions');
  const tb = useTranslations('nav.bottom');
  const back = useReturnPath();
  return (
    <>
      <div className="account-menu__identity">
        <span className="account-menu__identity-text"><strong>{t('signedOut')}</strong><span>{ts('signInToKeep')}</span></span>
      </div>
      <div className="account-menu__section">
        <Link href={signInHref(back.path)} {...back.press} className="account-menu__row" title={ts('signInToKeep')}>
          <AccountMenuRowBody row={{ icon: 'person', label: tb('signIn') }} />
        </Link>
        <GuestRows close={close} />
      </div>
      <AccountPlaces />
      {more?.(close)}
      <AccountAppearance />
    </>
  );
}

/** The account control with nobody signed in: it opens the same menu, which says so, offers sign-in and shows what an account holds. */
export function GuestAccountMenu({ variant = 'rail', current, more, onNavigate }: {
  variant?: 'rail' | 'bar';
  /** The person is in My account. */
  current?: boolean;
  /** The seat's own rows. */
  more?: MoreRows;
  onNavigate?: (() => void) | undefined;
}) {
  const t = useTranslations('accountMenu');

  return (
    <AccountMenuShell
      variant={variant}
      label={t('menuLabel')}
      current={current}
      onNavigate={onNavigate}
      trigger={(
        <>
          <span className="nav-item-icon"><Icon name="person" size={21} /></span>
          <span className="account-menu__short">{t('menuLabel')}</span>
          <span className="account-menu__who"><strong>{t('myAccount')}</strong><small>{t('signedOut')}</small></span>
        </>
      )}
    >
      {(close) => <GuestAccountRows close={close} more={more} />}
    </AccountMenuShell>
  );
}
