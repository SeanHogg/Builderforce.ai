import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { useAuth } from '@/lib/AuthContext';
import { openCommandPalette } from '@/lib/commandPalette';
import { useModKeyLabel } from '@/lib/shortcutLabel';
import { useNewCanvas } from './useNewCanvas';

/** The palette's key; the modifier before it is the device's own (`useModKeyLabel`). */
const SEARCH_KEY = 'K';

/**
 * The top of the menu: New and Search, above the line. Same rows in both widths; the shortcut hint is drawn in the open
 * menu only, and is always in the tooltip.
 *
 * Search only exists where the palette does (it self-gates on a workspace), so a
 * signed-out visitor is not offered a door that does not open.
 */
export function RailTop({ onNavigate }: { onNavigate?: (() => void) | undefined }) {
  const t = useTranslations('nav');
  const tp = useTranslations('commandPalette');
  const { hasTenant } = useAuth();
  const { newCanvas } = useNewCanvas(onNavigate);
  const searchShortcut = `${useModKeyLabel()} ${SEARCH_KEY}`;

  return (
    <div className="nav-rail-top">
      <button type="button" className="nav-item" onClick={newCanvas} title={t('rail.newApp')} data-label={t('rail.newApp')}>
        <span className="nav-item-icon"><Icon name="plus" size={21} /></span>
        <span className="nav-item-label">{t('rail.newApp')}</span>
      </button>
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
