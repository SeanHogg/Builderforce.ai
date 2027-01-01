import { useTranslations } from 'next-intl';
import { visitTown } from '@/lib/canvas/worldTown';
import { useWorldDoor } from './useWorldDoor';

/** What the product's mark leads to, and says: the whole World, or the account's own home where it has no World. */
export function useBrandDoor(): { href: string; label: string; title: string; onClick?: () => void } {
  const t = useTranslations('nav');
  const { href, home } = useWorldDoor();
  if (home !== null) return { href: home, label: t('tab.home'), title: t('tab.home') };
  const label = t('crumbs.worldTitle');
  // Already over the World, the link changes nothing: the camera goes back out from the town it is at.
  return { href, label, title: label, onClick: () => visitTown(null, href) };
}
