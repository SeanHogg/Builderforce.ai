import { Fragment, type ReactElement } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ActivePlace } from '@/components/shell/ActivePlace';
import { Icon } from '@/components/ui/Icon';
import { useStageNavigate } from '@/lib/useStageNavigate';
import { useWorldDoor } from './useWorldDoor';

/**
 * Where you are off the World, in the words of the World's own header: World › town › place. World leads back to it, the town to its
 * first place (`useStageNavigate`), and the last one is the page on screen. A page no place holds is named by its destination, and
 * one outside the menu has only the way to the World. An account with no World starts at the
 * town. At 640px and below the panel's title says it, so this is not shown.
 */
export function PlaceCrumbs() {
  const t = useTranslations('nav');
  const navigate = useStageNavigate();
  const world = useWorldDoor();
  return (
    <ActivePlace>
      {({ group, place }) => {
        const town = place?.stage ?? group?.stage;
        const here = place ?? group;
        const crumbs: ReactElement[] = [];
        if (world.home === null) crumbs.push(<Link key="world" href={world.href} title={t('crumbs.worldTitle')}>{t('crumbs.world')}</Link>);
        if (town) crumbs.push(<button key="town" type="button" data-stage={town} onClick={() => navigate(town)}>{t(`stage.${town}`)}</button>);
        if (here) crumbs.push(<b key="here" aria-current="page">{t(here.labelKey)}</b>);
        return (
          <nav className="topbar-crumbs" aria-label={t('crumbs.label')} data-testid="place-crumbs">
            {crumbs.map((crumb, index) => <Fragment key={crumb.key}>{index > 0 && <span aria-hidden="true"><Icon name="chevron-right" size={14} /></span>}{crumb}</Fragment>)}
          </nav>
        );
      }}
    </ActivePlace>
  );
}
