import { useCallback, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { useMenuKeys } from './navigation/useMenuKeys';
import { useOpenMenu } from './navigation/useOpenMenu';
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
  /** Puts the open menu away: a press outside it, Escape, or a place chosen in it. */
  onCollapse?: () => void;
}

/**
 * The menu (docs/specs/agent-world-systems.md §4): New and Search, the World and its five towns
 * (`NavAreas`), then Account and the foot. A narrow rail of icons over their names; its foot opens
 * the full menu, which lies over the work. A phone has `MobileBottomNav` instead.
 *
 * It only arranges them. Which places exist, which are open to this visitor and
 * which one is on screen is decided from `lib/navPlaces.ts`; the sections and views
 * inside a place are that page's own header (`ShellIndex`).
 */
export default function Sidebar({ collapsed, onToggleCollapsed, onCollapse }: SidebarProps) {
  const t = useTranslations('nav');
  const menu = useRef<HTMLElement | null>(null);
  useMenuKeys(menu);
  const collapse = useCallback(() => onCollapse?.(), [onCollapse]);
  useOpenMenu(menu, !collapsed, collapse);

  return (
    <>
      <nav ref={menu} className={`nav ${collapsed ? 'collapsed' : ''}`} aria-label={t('menu')}>
        <RailTop onNavigate={collapse} />

        <div className="nav-main">
          <NavAreas collapsed={collapsed} onNavigate={collapse} />
        </div>

        <RailBottom collapsed={collapsed} toggle={<NavCollapseToggle collapsed={collapsed} onToggle={onToggleCollapsed} />} onNavigate={collapse} />
      </nav>
      <PendingRenames />
      {/* The palette is mounted ONCE, here, outside the nav, which a phone does not draw. Its Search row is in `RailTop`; Ctrl/Cmd+K is its own. */}
      <CommandPalette />
    </>
  );
}
