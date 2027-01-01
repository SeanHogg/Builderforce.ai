import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { IconBar } from '@builderforce/design-system/react';
import { TabCountBadge } from '@/components/TabCountBadge';
import { useNavCounts } from '@/lib/navCounts';
import { ActivePlace } from './ActivePlace';

/**
 * The open place's header rows: its sections as icons, and under them the views of
 * the open section.
 *
 * Both self-hide, because one of anything is not a choice: a place with one section
 * draws no section row, a section with one view no second row, and a page no place
 * holds draws nothing. Every item is a link to the view's own address, so a deep
 * link, a refresh and the Back button land on the same header.
 */
export function ShellIndex() {
  const t = useTranslations('nav');
  const counts = useNavCounts();

  return (
    <ActivePlace>
      {({ place, section, view }) => {
        if (!place || !section) return null;
        const showSections = place.sections.length > 1;
        const showViews = section.views.length > 1;
        if (!showSections && !showViews) return null;
        return (
          <div className="shell-index">
            {showSections && (
              <IconBar
                label={t(place.labelKey)}
                value={section.id}
                linkAs={Link}
                items={place.sections.map(({ id, labelKey, icon, views }) => ({ id, label: t(labelKey), icon, href: views[0]?.href }))}
              />
            )}
            {showViews && (
              <IconBar
                label={t(section.labelKey)}
                value={view?.id ?? null}
                linkAs={Link}
                items={section.views.map(({ id, labelKey, icon, href, countKey }) => ({
                  id,
                  label: t(labelKey),
                  icon,
                  href,
                  badge: countKey ? <TabCountBadge count={counts[countKey]} /> : undefined,
                }))}
              />
            )}
          </div>
        );
      }}
    </ActivePlace>
  );
}

export default ShellIndex;
