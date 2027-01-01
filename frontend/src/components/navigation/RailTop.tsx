import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { useAuth } from '@/lib/AuthContext';
import { openCommandPalette } from '@/lib/commandPalette';
import { useModKeyLabel } from '@/lib/shortcutLabel';
import { useLeaveBoardGuard } from './useLeaveBoardGuard';
import { useNewCanvas } from './useNewCanvas';
import { CANVAS_ROUTE } from '@/lib/canvas/canvasHost';

/** World opens the canvas library, the one "start from the beginning" page. */
const WORLD_HREF = CANVAS_ROUTE;
/** The palette's key; the modifier before it is the device's own (`useModKeyLabel`). */
const SEARCH_KEY = 'K';

/**
 * The top cluster of the left rail: New, Search, World. Same rows in both
 * widths — the collapsed icon rail keeps the icon and the tooltip (`data-label`),
 * the labels and the shortcut hint fold away in CSS.
 *
 * Search only exists where the palette does (it self-gates on a workspace), so a
 * signed-out visitor is not offered a door that does not open.
 */
export function RailTop({ onNavigate }: { onNavigate?: () => void }) {
  const t = useTranslations('nav');
  const tp = useTranslations('commandPalette');
  const pathname = usePathname() || '';
  const { hasTenant } = useAuth();
  const { newCanvas } = useNewCanvas(onNavigate);
  const leaveForWorld = useLeaveBoardGuard(onNavigate);
  const searchShortcut = `${useModKeyLabel()} ${SEARCH_KEY}`;
  const worldActive = pathname === WORLD_HREF || pathname.startsWith(`${WORLD_HREF}/`);

  return (
    <div className="nav-rail-top">
      <button
        type="button"
        className="nav-item nav-item--new"
        onClick={newCanvas}
        data-label={t('rail.newApp')}
      >
        <span className="nav-item-icon"><Icon name="plus" size={18} /></span>
        <span className="nav-item-label">{t('rail.newApp')}</span>
      </button>
      {hasTenant && (
        <button
          type="button"
          className="nav-item"
          onClick={() => { onNavigate?.(); openCommandPalette(); }}
          aria-label={tp('openAria')}
          data-label={`${tp('trigger')} · ${searchShortcut}`}
        >
          <span className="nav-item-icon"><Icon name="search" size={18} /></span>
          <span className="nav-item-label">{tp('trigger')}</span>
          <kbd className="nav-item__kbd" aria-hidden="true">{searchShortcut}</kbd>
        </button>
      )}
      <Link
        href={WORLD_HREF}
        onClick={leaveForWorld}
        className={`nav-item${worldActive ? ' active' : ''}`}
        aria-current={worldActive ? 'page' : undefined}
        data-label={t('rail.world')}
      >
        <span className="nav-item-icon"><Icon name="globe" size={18} /></span>
        <span className="nav-item-label">{t('rail.world')}</span>
      </Link>
    </div>
  );
}
