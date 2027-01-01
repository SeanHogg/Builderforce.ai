import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { useNavPlaces } from '@/lib/destinations/useNavPlaces';
import { railRows } from '@/lib/navPlaces';
import { usePlanSummary } from '@/lib/usePlanSummary';

/** Settings views a person looks for by name here, not through Settings. */
const SHORTCUTS = ['settings:/billing', 'settings:/tenants'];

/** The account's own places (my work, my profile) with billing and the workspace switch, as rows of the account menu. */
export function AccountPlaces() {
  const t = useTranslations('nav');
  const { places } = useNavPlaces();
  const shortcuts = places.filter((place) => place.stage === 'admin')
    .flatMap((place) => place.sections.flatMap((section) => section.views))
    .filter((view) => SHORTCUTS.includes(view.id));
  // A place opens on its first view, under the place's own name.
  const rows = [
    ...railRows(places, 'admin').flatMap((row) => row.views.slice(0, 1).map((view) => ({ view, named: row }))),
    ...shortcuts.map((view) => ({ view, named: view })),
  ];
  if (rows.length === 0) return null;
  return (
    <div className="account-menu__section">
      {rows.map(({ view, named }) => (
        <Link key={named.id} href={view.href} role="menuitem" className="account-menu__row">
          <Icon source={named.icon} size={17} className="ui-icon account-menu__row-icon" />
          <span className="account-menu__row-label">{t(named.labelKey as never)}</span>
        </Link>
      ))}
    </div>
  );
}

/** The plan beside the person's name; nothing until it is known. */
export function PlanName() {
  const label = usePlanSummary()?.label;
  return label ? `, ${label}` : null;
}
