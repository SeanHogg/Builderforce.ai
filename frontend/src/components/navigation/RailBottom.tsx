import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { useAuth } from '@/lib/AuthContext';
import { signInHref } from '@/lib/auth';
import { ACCOUNT_KEY } from '@/lib/shellKeys';
import { AccountMenu } from '@/components/account/AccountMenu';
import { AccountPlaces, PlanName } from '@/components/account/AccountPlaces';
import { LegalStrip } from '@/components/legal/LegalStrip';
import UsageMeter from '@/components/UsageMeter';
import { HelpMenu } from './HelpMenu';

/** Signed out there is no account to open, so the same row is the way to one. */
function SignInRow() {
  const t = useTranslations('accountMenu');
  const ts = useTranslations('sessions');
  const pathname = usePathname() || '';
  return (
    <Link href={signInHref(pathname)} className="nav-item" title={ts('signInToKeep')} aria-keyshortcuts={ACCOUNT_KEY}>
      <span className="nav-item-icon"><Icon name="person" size={21} /></span>
      <span className="nav-item-label">{t('menuLabel')}</span>
    </Link>
  );
}

/**
 * THE BOTTOM OF THE RAIL — pinned there by its own `margin-top:auto` (see
 * `.nav-rail-bottom`), not trailing the towns. The leftover height is the
 * margin BETWEEN the scroll area and this cluster, so neither box stretches.
 *
 * Account (the ONE account menu, with the account's own places and usage in it), then the
 * foot: copyright and version in the open menu, Help, and whatever opens and closes the menu.
 */
export function RailBottom({ collapsed, toggle, onNavigate }: { collapsed: boolean; toggle?: ReactNode; onNavigate?: (() => void) | undefined }) {
  const pathname = usePathname() || '';
  const { isAuthenticated } = useAuth();

  return (
    <div className="nav-rail-bottom">
      {/* Self-gating: renders nothing for a signed-out visitor. Following one of its rows opens a page, and a new page closes it. */}
      <AccountMenu
        key={pathname}
        variant="rail"
        plan={!collapsed && <PlanName />}
        extras={<><AccountPlaces /><UsageMeter /></>}
      />
      {!isAuthenticated && <SignInRow />}

      <div className="nav-foot">
        {!collapsed && <LegalStrip className="nav-foot__text" />}
        <HelpMenu onNavigate={onNavigate} />
        {toggle}
      </div>
    </div>
  );
}
