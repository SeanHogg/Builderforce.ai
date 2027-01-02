import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/ui/Icon';
import { useRefusal } from '@/lib/accountRoutes';
import { useAuth } from '@/lib/AuthContext';
import { CANVAS_ROUTE } from '@/lib/canvas/canvasHost';
import { askForWorldSearch } from '@/lib/canvas/worldAsked';
import { openCommandPalette } from '@/lib/commandPalette';
import { SEARCH_KEY, WORLD_SEARCH_KEY } from '@/lib/shellKeys';
import { useModKeyLabel } from '@/lib/shortcutLabel';
import { useNewCanvas } from './useNewCanvas';

/**
 * The top of the menu: New and Search, above the line. Same rows in both widths; the shortcut hint is drawn in the open
 * menu only, and is always in the tooltip.
 *
 * With a workspace, Search is the palette, which exists only there. Without one it is the World's own search, which everybody who may
 * open the World has; away from the World it goes there first. Neither row is for an account that may not open the canvas.
 */
export function RailTop({ withNew = true, onNavigate }: { withNew?: boolean; onNavigate?: (() => void) | undefined }) {
  const t = useTranslations('nav');
  const tp = useTranslations('commandPalette');
  const tw = useTranslations('agentWorldShell');
  const router = useRouter();
  const { hasTenant } = useAuth();
  const { newCanvas } = useNewCanvas(onNavigate);
  const hasWorld = useRefusal()(CANVAS_ROUTE) === null;
  const offersNew = hasWorld && withNew;
  const mod = useModKeyLabel();
  const search = hasTenant
    ? { name: tp('openAria'), label: tp('trigger'), key: `${mod} ${SEARCH_KEY}`, open: openCommandPalette }
    : hasWorld ? { name: tw('search'), label: tw('search'), key: WORLD_SEARCH_KEY, open: () => { if (!askForWorldSearch()) router.push(CANVAS_ROUTE); } } : null;

  if (!offersNew && !search) return null;
  return (
    <div className="nav-rail-top">
      {offersNew && (
        <button type="button" className="nav-item" onClick={newCanvas} title={t('rail.newApp')} data-label={t('rail.newApp')}>
          <span className="nav-item-icon"><Icon name="plus" size={21} /></span>
          <span className="nav-item-label">{t('rail.newApp')}</span>
        </button>
      )}
      {search && (
        <button
          type="button"
          className="nav-item"
          onClick={() => { onNavigate?.(); search.open(); }}
          aria-label={search.name}
          title={`${search.label} · ${search.key}`}
          data-label={`${search.label} · ${search.key}`}
        >
          <span className="nav-item-icon"><Icon name="search" size={21} /></span>
          <span className="nav-item-label">{search.label}</span>
          <kbd className="nav-item__kbd" aria-hidden="true">{search.key}</kbd>
        </button>
      )}
    </div>
  );
}
