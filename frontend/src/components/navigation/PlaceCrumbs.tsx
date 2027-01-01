import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ActivePlace } from '@/components/shell/ActivePlace';
import { CANVAS_ROUTE } from '@/lib/canvas/canvasHost';
import { useStageNavigate } from '@/lib/useStageNavigate';

/**
 * Where you are off the World, in the words of the World's own header: World › town › place. World leads back to it, the town to its
 * first place (`useStageNavigate`), and the last one is the page on screen. A page no place holds is named by its destination, and
 * one outside the menu has only the way to the World. At 640px and below the panel's title says it, so this is not shown.
 */
export function PlaceCrumbs() {
  const t = useTranslations('nav');
  const navigate = useStageNavigate();
  return (
    <ActivePlace>
      {({ group, place }) => {
        const town = place?.stage ?? group?.stage;
        const here = place ?? group;
        return (
          <nav className="topbar-crumbs" aria-label={t('crumbs.label')} data-testid="place-crumbs">
            <Link href={CANVAS_ROUTE} title={t('crumbs.worldTitle')}>{t('crumbs.world')}</Link>
            {town && <><span aria-hidden="true">›</span><button type="button" data-stage={town} onClick={() => navigate(town)}>{t(`stage.${town}`)}</button></>}
            {here && <><span aria-hidden="true">›</span><b aria-current="page">{t(here.labelKey)}</b></>}
          </nav>
        );
      }}
    </ActivePlace>
  );
}
