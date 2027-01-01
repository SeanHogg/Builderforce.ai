import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/lib/AuthContext';
import SessionList from './SessionList';
import { optionalSurface } from './recoverableSurface';
import { NavAreas } from './navigation/NavAreas';
import { NavCollapseToggle } from './navigation/NavCollapseToggle';
import { PendingRenames } from './navigation/PendingRenames';
import { RailTop } from './navigation/RailTop';
import { RailBottom } from './navigation/RailBottom';
import { CommandPalette } from './workspace/CommandPalette';

// Signed-in only, and it reads the workspace's installs: kept out of the first-paint closure.
const InstalledAppsNav = optionalSurface(() => dynamic(() => import('./navigation/InstalledAppsNav').then((m) => m.InstalledAppsNav), { ssr: false }));

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapsed: () => void;
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}

/**
 * The left panel: New, Search and World, the person's own sessions, the five areas
 * and Account (`NavAreas`), then the bottom cluster.
 *
 * It only arranges them. Which places exist, which are open to this visitor and
 * which one is on screen is decided by `NavAreas` from `lib/navPlaces.ts`; the
 * sections and views inside a place are that page's own header (`ShellIndex`).
 */
export default function Sidebar({ collapsed, onToggleCollapsed, mobileOpen = false, onMobileClose }: SidebarProps) {
  const pathname = usePathname() || '';
  const t = useTranslations('nav');
  const { isAuthenticated } = useAuth();

  return (
    <>
      <div className={`nav-backdrop${mobileOpen ? ' open' : ''}`} onClick={onMobileClose} aria-hidden="true" />
      <nav className={`nav ${collapsed ? 'collapsed' : ''}${mobileOpen ? ' mobile-open' : ''}`}>
        {/* Mobile drawer header (hidden on desktop via CSS) */}
        <div className="nav-mobile-head">
          <span className="nav-mobile-title">{t('menu')}</span>
          <button type="button" className="nav-mobile-close" onClick={onMobileClose} aria-label={t('closeMenu')}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="6" y1="6" x2="18" y2="18" />
              <line x1="18" y1="6" x2="6" y2="18" />
            </svg>
          </button>
        </div>

        <RailTop onNavigate={onMobileClose} />

        <div className="nav-main">
          {/* The person's own work leads. Collapsed to the icon rail there is no
              room for titles, so the sessions fold away and the places
              stay — the rail is a way back to a place, not to a board. */}
          {collapsed ? <PendingRenames /> : <SessionList onNavigate={onMobileClose} />}
          <NavAreas collapsed={collapsed} onNavigate={onMobileClose} />
          {/* Capability apps this workspace installed from the marketplace. */}
          {isAuthenticated && <InstalledAppsNav pathname={pathname} collapsed={collapsed} onNavigate={onMobileClose} />}
        </div>

        {/* Pinned bottom cluster: usage, Help, the avatar row (the one account menu), legal. */}
        <RailBottom collapsed={collapsed} onNavigate={onMobileClose} />

        <NavCollapseToggle collapsed={collapsed} onToggle={onToggleCollapsed} />
      </nav>
      {/* The palette is mounted ONCE, here, outside the nav (a transformed drawer would
          re-parent its fixed overlay). Its Search row is in `RailTop`; Ctrl/Cmd+K is its own. */}
      <CommandPalette />
    </>
  );
}
