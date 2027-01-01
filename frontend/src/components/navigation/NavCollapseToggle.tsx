import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { useModKeyLabel } from '@/lib/shortcutLabel';

/** The toggle's keys; the modifier before the first is the device's own (`useModKeyLabel`). */
const TOGGLE_KEY = 'B';
const BARE_TOGGLE_KEY = '[';

/**
 * The chevron at the foot of the rail. The handle that opens the full menu is the handle that
 * closes it again, in the SAME place; only the chevron turns.
 * Ctrl/Cmd+B and `[` do the same thing (`useSidebarCollapse`).
 */
export function NavCollapseToggle({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const t = useTranslations('nav');
  const shortcut = `${useModKeyLabel()} ${TOGGLE_KEY} · ${BARE_TOGGLE_KEY}`;
  const label = collapsed ? t('expandSidebar') : t('collapseSidebar');
  return (
    <button
      type="button"
      className="nav-mini nav-collapse-toggle"
      onClick={onToggle}
      aria-label={label}
      aria-expanded={!collapsed}
      aria-keyshortcuts="Control+B Meta+B ["
    >
      <Icon name="chevron-right" size={18} />
      <span className="nav-collapse-tooltip" role="tooltip">
        {`${label} · ${shortcut}`}
      </span>
    </button>
  );
}
