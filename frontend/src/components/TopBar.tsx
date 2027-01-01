import { createPortal } from 'react-dom';
import { Icon } from '@/components/ui/Icon';
import { Select } from '@/components/Select';

import { BrandLockup } from '@/components/BrandLockup';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/lib/AuthContext';
import { useRolePreview, type PreviewRole } from '@/lib/RolePreviewContext';
import { ROLE_ORDER } from '@/lib/rbac';
import { useEmulation } from '@/lib/EmulationContext';
import ShoppingCart from './ShoppingCart';
import { MessageHubPanel } from './messages/MessageHub';
import { NotificationsPanel } from './account/NotificationsPanel';
import { ManagerStatusIndicator } from './ManagerStatusIndicator';
import { TenantProjectSwitcher } from './TenantProjectSwitcher';
import { hasWorldHeader, isStageRoute } from '@/lib/workbenchPolicy';
import dynamic from 'next/dynamic';
import { optionalSurface } from './recoverableSurface';
import { PlaceCrumbs } from './navigation/PlaceCrumbs';
import { useBrandDoor } from './navigation/useBrandDoor';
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

/** The dot on the header's People: it draws nothing itself, so it is off the first paint too. */
const BoardHeaderNews = optionalSurface(() => dynamic(
  () => import('./shell/BoardHeaderNews').then((module) => module.BoardHeaderNews),
  { ssr: false },
));

// Highest authority first, from the ONE ladder — a new role appears here by itself.
const PREVIEW_ROLES: PreviewRole[] = [...ROLE_ORDER].reverse();

/**
 * The top bar is ONE row: brand | project | place | right actions.
 *
 *  - brand: the lockup, which shows the whole World (`useBrandDoor`).
 *  - crumb: workspace / project (`TenantProjectSwitcher`).
 *  - place: World › town › place (`PlaceCrumbs`). The stages are the menu's towns.
 *  - right: the board's Saved / Share (`CanvasTopBarActions`, which gates
 *    itself on an active board), then attention and preview chrome.
 *
 * Where the page has the World's header (`hasWorldHeader`), that says all of this, signed in or not: here only the brand cell
 * stands, over the rail, and the actions go under the header's People (`boardSlot`).
 *
 * What it no longer carries: the Marketplace link (a REACH row in the menu), the
 * search trigger (the rail's Search row; Ctrl/Cmd+K is the palette's own) and the
 * account menu (the avatar row at the bottom of the rail).
 */
export default function TopBar({ boardSlot, onBoardNews }: {
  /** Where the page's header takes the actions; null ⇒ it shows none now, absent ⇒ they stand in this bar. */
  boardSlot?: HTMLElement | null;
  /** Told whether one of those actions has something to say while the page's header has them put away. */
  onBoardNews?: (attention: boolean) => void;
}) {
  const t = useTranslations('topbar');
  const tc = useTranslations('common');
  const brand = useBrandDoor();
  const pathname = usePathname() || '';
  const pageHasHeader = hasWorldHeader(pathname);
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

      {/* Saved + Share — self-gating: nothing renders without an active board. Over the whole World
          the board waits hidden behind the page, so nothing here may act on it. */}
      {!isStageRoute(pathname) && !pageHasHeader && <CanvasTopBarActions />}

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
        <BrandLockup
          {...brand}
          size={28}
          className="brand"
        >
          <span className="brand-name">{t('brandName')}</span>
          <span className="brand-badge">{t('betaBadge')}</span>
        </BrandLockup>
      </div>

      {!pageHasHeader && (
        <>
          <div className="topbar-crumb">
            <TenantProjectSwitcher />
          </div>
          <PlaceCrumbs />
        </>
      )}

      <div className="topbar-right">
        {boardSlot === undefined ? actions : boardSlot && createPortal(actions, boardSlot)}
        {isAuthenticated && onBoardNews && <BoardHeaderNews setup={showOnboarding} report={onBoardNews} />}

        {/* The surfaces the account menu's rows open (it lives in the rail). They
            are mounted by the SHELL rather than by the rows, because an open
            conversation or an open cart has to survive the menu closing — and, in
            the cart's case, a navigation. */}
        {isAuthenticated && <MessageHubPanel meId={user?.id ?? null} />}
        {isAuthenticated && <NotificationsPanel />}
        <ShoppingCart />
      </div>
    </header>
  );
}
