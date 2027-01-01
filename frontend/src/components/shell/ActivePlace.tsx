import { Suspense, type ReactNode } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useNavPlaces } from '@/lib/destinations/useNavPlaces';
import { findActiveGroup } from '@/lib/navGroups';
import { findActivePlace, type ActivePlace as ActivePlaceModel } from '@/lib/navPlaces';

/** The `?tab=` reader — the only part that suspends. */
function QueryTab({ children }: { children: (tab: string) => ReactNode }) {
  return children(useSearchParams().get('tab') ?? '');
}

/**
 * Hands its child the place, section and view on screen.
 *
 * `useSearchParams()` needs a Suspense boundary above it, and the shell renders
 * above the layout's only one, so a prerendered page would fail the build. This
 * component owns that boundary, and only for a destination whose views live in
 * `?tab=`: a route destination's view is its path, so it still prerenders whole.
 * The fallback is the same child on the destination's default view.
 */
export function ActivePlace({ children }: { children: (active: ActivePlaceModel) => ReactNode }) {
  const pathname = usePathname() || '';
  const { groups, places } = useNavPlaces();
  const draw = (tab: string) => children(findActivePlace(pathname, tab, groups, places));
  if (findActiveGroup(pathname, groups)?.tabKind !== 'query') return <>{draw('')}</>;
  return (
    <Suspense fallback={draw('')}>
      <QueryTab>{draw}</QueryTab>
    </Suspense>
  );
}

/** The open place's name, or `fallback` on a page no place holds. */
export function ActivePlaceName({ fallback = null }: { fallback?: ReactNode }) {
  const t = useTranslations('nav');
  return (
    <ActivePlace>
      {({ group, place }) => (place ? t(place.labelKey) : group ? t(group.labelKey) : fallback)}
    </ActivePlace>
  );
}
