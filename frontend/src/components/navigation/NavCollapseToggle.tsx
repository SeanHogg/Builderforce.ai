import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { MENU_CHORD_KEY, MENU_KEY } from '@/lib/shellKeys';
import { useModKeyLabel } from '@/lib/shortcutLabel';

/**
 * The chevron at the foot of the rail. The handle that opens the full menu is the handle that
 * closes it again, in the SAME place; only the chevron turns.
 * M, Ctrl/Cmd+B and `[` do the same thing (`useSidebarCollapse`).
 */
export function NavCollapseToggle({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const t = useTranslations('nav');
  const shortcut = `${MENU_KEY} · ${useModKeyLabel()} ${MENU_CHORD_KEY}`;
  const label = collapsed ? t('expandSidebar') : t('collapseSidebar');
  return (
    <button
      type="button"
      className="nav-mini nav-collapse-toggle"
      onClick={onToggle}
      aria-label={label}
      aria-expanded={!collapsed}
      aria-keyshortcuts="M Control+B Meta+B ["
    >
      <Icon name="chevron-right" size={18} />
      <span className="nav-collapse-tooltip" role="tooltip">
        {`${label} · ${shortcut}`}
      </span>
    </button>
  );
}
