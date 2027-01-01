import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { useRefusal } from '@/lib/accountRoutes';
import { useAuth } from '@/lib/AuthContext';
import { CANVAS_ROUTE } from '@/lib/canvas/canvasHost';
import { openCommandPalette } from '@/lib/commandPalette';
import { SEARCH_KEY } from '@/lib/shellKeys';
import { useModKeyLabel } from '@/lib/shortcutLabel';
import { useNewCanvas } from './useNewCanvas';

/**
 * The top of the menu: New and Search, above the line. Same rows in both widths; the shortcut hint is drawn in the open
 * menu only, and is always in the tooltip.
 *
 * Search only exists where the palette does (it self-gates on a workspace), so a
 * signed-out visitor is not offered a door that does not open. New likewise: not for an account that may not open the canvas.
 */
export function RailTop({ withNew = true, onNavigate }: { withNew?: boolean; onNavigate?: (() => void) | undefined }) {
  const t = useTranslations('nav');
  const tp = useTranslations('commandPalette');
  const { hasTenant } = useAuth();
  const { newCanvas } = useNewCanvas(onNavigate);
  const offersNew = useRefusal()(CANVAS_ROUTE) === null && withNew;
  const searchShortcut = `${useModKeyLabel()} ${SEARCH_KEY}`;

  if (!offersNew && !hasTenant) return null;
  return (
    <div className="nav-rail-top">
      {offersNew && (
        <button type="button" className="nav-item" onClick={newCanvas} title={t('rail.newApp')} data-label={t('rail.newApp')}>
          <span className="nav-item-icon"><Icon name="plus" size={21} /></span>
          <span className="nav-item-label">{t('rail.newApp')}</span>
        </button>
      )}
      {hasTenant && (
        <button
          type="button"
          className="nav-item"
          onClick={() => { onNavigate?.(); openCommandPalette(); }}
          aria-label={tp('openAria')}
          title={`${tp('trigger')} · ${searchShortcut}`}
          data-label={`${tp('trigger')} · ${searchShortcut}`}
        >
          <span className="nav-item-icon"><Icon name="search" size={21} /></span>
          <span className="nav-item-label">{tp('trigger')}</span>
          <kbd className="nav-item__kbd" aria-hidden="true">{searchShortcut}</kbd>
        </button>
      )}
    </div>
  );
}
