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

/** The composer home — the canvas library, the one "start from the beginning" page. */
const HOME_HREF = CANVAS_ROUTE;
/** The palette's key; the modifier before it is the device's own (`useModKeyLabel`). */
const SEARCH_KEY = 'K';

/**
 * The top cluster of the left rail: New app, Search, Home. Same rows in both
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
  const leaveForHome = useLeaveBoardGuard(onNavigate);
  const searchShortcut = `${useModKeyLabel()} ${SEARCH_KEY}`;
  const homeActive = pathname === HOME_HREF || pathname.startsWith(`${HOME_HREF}/`);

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
        href={HOME_HREF}
        onClick={leaveForHome}
        className={`nav-item${homeActive ? ' active' : ''}`}
        aria-current={homeActive ? 'page' : undefined}
        data-label={t('rail.home')}
      >
        <span className="nav-item-icon"><Icon name="home" size={18} /></span>
        <span className="nav-item-label">{t('rail.home')}</span>
      </Link>
    </div>
  );
}
