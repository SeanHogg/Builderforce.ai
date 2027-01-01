import { useRef } from 'react';
import { useTranslations } from 'next-intl';
import { useMenuKeys } from './navigation/useMenuKeys';
import { NavAreas } from './navigation/NavAreas';
import { NavCollapseToggle } from './navigation/NavCollapseToggle';
import { PendingRenames } from './navigation/PendingRenames';
import { RailTop } from './navigation/RailTop';
import { RailBottom } from './navigation/RailBottom';
import { CommandPalette } from './workspace/CommandPalette';

interface SidebarProps {
  /** The narrow icon rail, which is how the menu stands until a person opens it. */
  collapsed: boolean;
  onToggleCollapsed: () => void;
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}

/**
 * The menu (docs/specs/agent-world-systems.md §4): New and Search, the World and its five towns
 * (`NavAreas`), then Account and the foot. A narrow rail of icons over their names; its foot opens
 * the full menu, which lies over the work.
 *
 * It only arranges them. Which places exist, which are open to this visitor and
 * which one is on screen is decided from `lib/navPlaces.ts`; the sections and views
 * inside a place are that page's own header (`ShellIndex`).
 */
export default function Sidebar({ collapsed, onToggleCollapsed, mobileOpen = false, onMobileClose }: SidebarProps) {
  const t = useTranslations('nav');
  const menu = useRef<HTMLElement | null>(null);
  useMenuKeys(menu);

  return (
    <>
      <div className={`nav-backdrop${mobileOpen ? ' open' : ''}`} onClick={onMobileClose} aria-hidden="true" />
      <nav ref={menu} className={`nav ${collapsed ? 'collapsed' : ''}${mobileOpen ? ' mobile-open' : ''}`} aria-label={t('menu')}>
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
          <NavAreas collapsed={collapsed} drawer={mobileOpen} onNavigate={onMobileClose} />
        </div>

        <RailBottom collapsed={collapsed && !mobileOpen} toggle={<NavCollapseToggle collapsed={collapsed} onToggle={onToggleCollapsed} />} onNavigate={onMobileClose} />
      </nav>
      <PendingRenames />
      {/* The palette is mounted ONCE, here, outside the nav (a transformed drawer would
          re-parent its fixed overlay). Its Search row is in `RailTop`; Ctrl/Cmd+K is its own. */}
      <CommandPalette />
    </>
  );
}
