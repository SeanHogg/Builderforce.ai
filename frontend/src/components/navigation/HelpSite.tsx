import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { PUBLIC_NAV, destTitleKey } from '@/lib/publicDestinations';
import { learnColumns, productColumns } from '@/lib/publicMenus';

/** The two parts of the site with pages of their own behind them. */
const SITE_MENUS = { product: productColumns, learn: learnColumns } as const;
export type SiteMenu = keyof typeof SITE_MENUS;

/** A page of the site, where the site's own header would have shown it: the World draws its own header for everybody. */
function SiteLink({ href, icon, label, leave }: { href: string; icon: string; label: string; leave: () => void }) {
  return <Link href={href} className="account-menu__row" onClick={leave}>
    <Icon source={icon} size={17} className="ui-icon account-menu__row-icon" /><span className="account-menu__row-label">{label}</span>
  </Link>;
}

/** The site, for a visitor who is not signed in: Home, Product, Learn and the site header's own links (`PUBLIC_NAV`). */
export function HelpSiteRows({ show, leave }: { show: (menu: SiteMenu) => void; leave: () => void }) {
  const t = useTranslations();
  return <nav className="account-menu__section nav-help__site" aria-label={t('marketingNav.primaryNav')}>
    <SiteLink href="/" icon="home" label={t('marketingNav.home')} leave={leave} />
    {(Object.keys(SITE_MENUS) as SiteMenu[]).map((menu) => <button key={menu} type="button" className="account-menu__row" onClick={() => show(menu)}>
      <Icon name={menu === 'product' ? 'board' : 'document'} size={17} className="ui-icon account-menu__row-icon" />
      <span className="account-menu__row-label">{t(`marketingNav.${menu}`)}</span>
      <Icon name="chevron-right" size={15} />
    </button>)}
    {PUBLIC_NAV.map((entry) => <SiteLink key={entry.id} href={entry.marketingHref} icon={entry.icon} label={t(destTitleKey(entry))} leave={leave} />)}
  </nav>;
}

/** What is under Product or Learn, in the columns of the site's own menu. */
export function HelpSiteMenu({ menu, leave }: { menu: SiteMenu; leave: () => void }) {
  const t = useTranslations();
  return <>{SITE_MENUS[menu]().map((column) => <section key={column.key} className="account-menu__section" aria-label={t(column.headingKey)}>
    <p className="nav-help__heading">{t(column.headingKey)}</p>
    {column.rows.map((row) => <SiteLink key={row.id} href={row.href} icon={row.icon} label={t(row.titleKey)} leave={leave} />)}
  </section>)}</>;
}
