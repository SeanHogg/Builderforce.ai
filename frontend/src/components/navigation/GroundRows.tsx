import Link from 'next/link';
import type { MouseEvent } from 'react';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { groundRows } from '@/lib/navPlaces';
import type { Stage } from '@/lib/navGroups';
import { useWorldFlight } from './flyToArea';

/** The places of a town that are ground of the World (`GROUND_ROWS`, the town's buildings too): choosing one flies there, and opens no page. */
export function GroundRows({ stage, onNavigate }: { stage: Stage; onNavigate?: ((event: MouseEvent<HTMLElement>) => void) | undefined }) {
  const t = useTranslations('nav');
  const { noWorld, href, ask } = useWorldFlight();
  // An account with no World has no ground to go to.
  if (noWorld) return null;
  return groundRows(stage).map(({ id, labelKey, icon }) => {
    const label = t(labelKey);
    const shared = {
      className: 'nav-item flex items-center', title: label, 'data-label': label,
      onClick: (event: MouseEvent<HTMLElement>) => { ask(id); onNavigate?.(event); },
    };
    const body = <>
      <span className="nav-item-icon"><Icon source={icon} /></span>
      <span className="nav-item-label">{label}</span>
    </>;
    return href === null
      ? <button key={id} type="button" {...shared}>{body}</button>
      : <Link key={id} href={href} {...shared}>{body}</Link>;
  });
}
