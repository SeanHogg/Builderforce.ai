import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { ButtonLink } from '@/components/ui';
import { useAuth } from '@/lib/AuthContext';
import { signInHref } from '@/lib/auth';
import { isStageRoute } from '@/lib/workbenchPolicy';
import { AccountMenu } from '@/components/account/AccountMenu';
import { LegalStrip } from '@/components/legal/LegalStrip';
import UsageMeter from '@/components/UsageMeter';

/**
 * THE BOTTOM OF THE RAIL — pinned there by its own `margin-top:auto` (see
 * `.nav-rail-bottom`), not trailing the stage list. The leftover height is the
 * margin BETWEEN the scroll area and this cluster, so neither box stretches.
 *
 * Top to bottom: the sign-in offer (signed out, off a stage route), the usage
 * meter (wide rail only), Help, the avatar row (the ONE account menu; avatar only
 * on the icon rail), the legal strip (wide rail only). Whichever survive still end
 * up at the bottom, so no rule names one of them.
 *
 * The sign-in offer is NOT on a stage route: the canvas already makes the same
 * offer from the top-right CTA, and a second copy down here would be one offer in
 * two visual languages on one screen.
 */
export function RailBottom({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const t = useTranslations('nav');
  const ts = useTranslations('sessions');
  const pathname = usePathname() || '';
  const { isAuthenticated } = useAuth();
  const onStage = isStageRoute(pathname);

  return (
    <div className="nav-rail-bottom">
      {!collapsed && !isAuthenticated && !onStage && (
        <div className="nav-footer">
          <ButtonLink href={signInHref(pathname)} variant="primary" size="sm" block>
            {ts('signInToKeep')}
          </ButtonLink>
        </div>
      )}

      {!collapsed && <UsageMeter />}

      <Link href="/docs" onClick={onNavigate} className="nav-item" data-label={t('rail.help')}>
        <span className="nav-item-icon"><Icon name="info" size={18} /></span>
        <span className="nav-item-label">{t('rail.help')}</span>
      </Link>

      {/* Self-gating: renders nothing for a signed-out visitor. */}
      <AccountMenu variant="rail" />

      {!collapsed && <LegalStrip className="nav-legal" />}
    </div>
  );
}
