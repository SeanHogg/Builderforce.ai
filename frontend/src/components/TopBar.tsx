import { createPortal } from 'react-dom';
import { Icon } from '@/components/ui/Icon';
import { Select } from '@/components/Select';

import { BrandLockup } from '@/components/BrandLockup';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/lib/AuthContext';
import { signInHref } from '@/lib/auth';
import { ButtonLink } from '@/components/ui';
import { ThemeToggleButton } from '@/components/ThemeToggleButton';
import { useRolePreview, type PreviewRole } from '@/lib/RolePreviewContext';
import { ROLE_ORDER } from '@/lib/rbac';
import { useEmulation } from '@/lib/EmulationContext';
import ShoppingCart from './ShoppingCart';
import { MessageHubPanel } from './messages/MessageHub';
import { NotificationsPanel } from './account/NotificationsPanel';
import { ManagerStatusIndicator } from './ManagerStatusIndicator';
import { TenantProjectSwitcher } from './TenantProjectSwitcher';
import { isStageRoute } from '@/lib/workbenchPolicy';
import { lensChromeForRoute } from '@/lib/canvasLens';
import dynamic from 'next/dynamic';
import { optionalSurface } from './recoverableSurface';
import { TopBarArc } from './navigation/TopBarArc';
import { OnboardingProgressPill } from './OnboardingProgressPill';
import { useOnboardingPrompt } from '@/lib/onboarding';

/**
 * Loaded off the first paint: it renders nothing without an active board, and its
 * sync indicator pulls the local-first board stack, which no other route needs.
 * `ssr: false` because it reads the board the browser holds.
 */
const CanvasTopBarActions = optionalSurface(() => dynamic(
  () => import('@/components/creation-canvas/chrome/CanvasTopBarActions').then((module) => module.CanvasTopBarActions),
  { ssr: false },
));

// Highest authority first, from the ONE ladder — a new role appears here by itself.
const PREVIEW_ROLES: PreviewRole[] = [...ROLE_ORDER].reverse();

/** The same breakpoint the nav drawer exists at (globals.css, mobile block). */
const PHONE_QUERY = '(max-width: 767px)';

/**
 * The top bar is ONE row: brand | crumb | arc | right actions.
 *
 *  - brand: the lockup. On a phone it opens the nav drawer instead of navigating.
 *  - crumb: workspace / project (`TenantProjectSwitcher`).
 *  - arc: Idea → Make → Run → Measure → Reach (`TopBarArc`).
 *  - right: the board's Saved / Share / Publish (`CanvasTopBarActions`, which gates
 *    itself on an active board), then attention and preview chrome.
 *
 * On board routes, the canvas header owns the workspace picker and phase stepper.
 *
 * What it no longer carries: the Marketplace link (a REACH row in the menu), the
 * search trigger (the rail's Search row; Ctrl/Cmd+K is the palette's own) and the
 * account menu (the avatar row at the bottom of the rail).
 */
export default function TopBar({ onMenuClick, boardSlot }: { onMenuClick?: () => void; boardSlot?: HTMLElement | null }) {
  const t = useTranslations('topbar');
  const tc = useTranslations('common');
  const pathname = usePathname() || '';
  const boardHasHeader = lensChromeForRoute(pathname)?.topChrome;
  const { user, isAuthenticated, hasTenant } = useAuth();
  const { previewRole, startPreview, exitPreview } = useRolePreview();
  const { emulation } = useEmulation();
  const { show: showOnboarding } = useOnboardingPrompt();

  const actions = (
    <>
      {previewRole && !boardSlot && (
        <span className="topbar-preview-info">
          <span aria-hidden="true"><Icon source="👁" size="1em" /></span>
          {t('previewingAs', { role: previewRole })}
        </span>
      )}

      {/* Saved + Share + Publish — self-gating: nothing renders without an active board. */}
      {!isStageRoute(pathname ?? '') && <CanvasTopBarActions />}

      {/* New-account setup progress — self-gates to nothing once onboarding is
          complete/dismissed or for non-owner members. */}
      {isAuthenticated && showOnboarding && <OnboardingProgressPill />}

      {/* Role preview — superadmin only, not during emulation */}
      {isAuthenticated && user?.isSuperadmin && !emulation && (
        <div className="topbar-role-preview">
          {previewRole ? (
            <>
              <span className="topbar-role-preview__badge">
                {t('previewBadge', { role: previewRole })}
              </span>
              <button
                type="button"
                className="topbar-role-preview__exit"
                onClick={exitPreview}
                title={t('exitPreview')}
              >
                ✕
              </button>
            </>
          ) : (
            <Select
              className="topbar-role-preview__select"
              value=""
              onChange={(e) => { if (e.target.value) startPreview(e.target.value as PreviewRole); }}
              title={t('previewSelectTitle')}
            >
              <option value="">{t('previewPlaceholder')}</option>
              {PREVIEW_ROLES.map((r) => (
                <option key={r} value={r}>{tc('tenantRoleLabel', { role: r })}</option>
              ))}
            </Select>
          )}
        </div>
      )}

      {/* Attention is workspace-scoped, so a person-level login alone is not
          sufficient while onboarding or before a workspace is selected. */}
      {hasTenant && <ManagerStatusIndicator />}
    </>
  );

  return (
    <header className={`topbar${previewRole ? ' topbar--role-preview' : ''}`}>
      <div className="topbar-left">
        {/* No menu to open, no hijack: a canvas lens that draws no rail passes no
            `onMenuClick`, and the brand stays a plain home link everywhere. */}
        <BrandLockup
          href={isAuthenticated ? '/dashboard' : '/'}
          label={t('brandAlt')}
          size={28}
          className="brand"
          onClick={(event) => {
            if (onMenuClick && window.matchMedia(PHONE_QUERY).matches) {
              event.preventDefault();
              onMenuClick();
            }
          }}
        >
          <span className="brand-name">{t('brandName')}</span>
          <span className="brand-badge">{t('betaBadge')}</span>
        </BrandLockup>
      </div>

      {!boardHasHeader && (
        <>
          <div className="topbar-crumb">
            <TenantProjectSwitcher />
          </div>
          <div className="topbar-arc">
            <TopBarArc />
          </div>
        </>
      )}

      <div className="topbar-right">
        {boardSlot ? createPortal(actions, boardSlot) : actions}

        {/* The surfaces the account menu's rows open (it lives in the rail). They
            are mounted by the SHELL rather than by the rows, because an open
            conversation or an open cart has to survive the menu closing — and, in
            the cart's case, a navigation. */}
        {isAuthenticated && <MessageHubPanel meId={user?.id ?? null} />}
        {isAuthenticated && <NotificationsPanel />}
        <ShoppingCart />

        {/* The shell is the same surface signed in or out (PRD 21 §0), so the way
            IN has to live in it. */}
        {!isAuthenticated && (
          <>
            <ThemeToggleButton />
            <ButtonLink href={signInHref(pathname)} variant="ghost" size="sm">{tc('signIn')}</ButtonLink>
            <ButtonLink href="/register" variant="primary" size="sm">{tc('getStarted')}</ButtonLink>
          </>
        )}
      </div>
    </header>
  );
}
