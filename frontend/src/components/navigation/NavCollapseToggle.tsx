import { useTranslations } from 'next-intl';
import { useModKeyLabel } from '@/lib/shortcutLabel';

/**
 * The chevron at the foot of the rail, behind a divider. The handle that collapses the
 * rail is the handle that expands it again, in the SAME place; only the chevron flips.
 * Ctrl/Cmd+B and `[` do the same thing (`useSidebarCollapse`).
 */
/** The toggle's keys; the modifier before the first is the device's own (`useModKeyLabel`). */
const TOGGLE_KEY = 'B';
const BARE_TOGGLE_KEY = '[';

export function NavCollapseToggle({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const t = useTranslations('nav');
  const shortcut = `${useModKeyLabel()} ${TOGGLE_KEY} · ${BARE_TOGGLE_KEY}`;
  const label = collapsed ? t('expandSidebar') : t('collapseSidebar');
  return (
    <button
      type="button"
      className="nav-collapse-toggle"
      onClick={onToggle}
      aria-label={label}
      aria-expanded={!collapsed}
      aria-keyshortcuts="Control+B Meta+B ["
      title={label}
    >
      <svg
        width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
        style={{ transform: collapsed ? 'rotate(180deg)' : 'none', transition: 'transform 0.18s ease' }}
      >
        <polyline points="15 18 9 12 15 6" />
      </svg>
      <span className="nav-collapse-tooltip" role="tooltip">
        {`${label} · ${shortcut}`}
      </span>
    </button>
  );
}
