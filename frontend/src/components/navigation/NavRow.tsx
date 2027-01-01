import Link from 'next/link';
import type { MouseEvent, ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';

/** How many things need the person here. Nothing waiting draws nothing: an empty pill reads as an alert. */
export function NeedsCount({ count }: { count: number }) {
  const t = useTranslations('nav.rail');
  if (count <= 0) return null;
  return <span className="nav-count" aria-label={t('needsYou', { count })}>{count > 99 ? '99+' : count}</span>;
}

/**
 * One row of the rail: an icon (a session's is its colour dot), a name, where it leads and what it counts.
 *
 * Locked is disabled, never hidden (PRD 21 §2.6 rule 7). A visitor with no account
 * sees the whole product's shape — what they cannot do yet reads as "not yet", not
 * as "this product does not do that". A `<span>` rather than a dimmed `<Link>`: an
 * anchor that looks disabled is still followable by keyboard and by middle-click,
 * so the state has to be the element, not a class on it.
 */
export function NavRow({ href, icon, dot, label, hint, active, lockedHint, end, onNavigate }: {
  href: string;
  icon?: string;
  /** A session's own colour, drawn in the icon's place. */
  dot?: string;
  label: string;
  /** Said as the tooltip in place of the name. */
  hint?: string | undefined;
  active: boolean;
  /** Set only on a row this visitor cannot open yet: why, as its tooltip. */
  lockedHint?: string | undefined;
  /** What the row counts, at its far end. */
  end?: ReactNode;
  onNavigate?: ((event: MouseEvent<HTMLElement>) => void) | undefined;
}) {
  const body = (
    <>
      <span className="nav-item-icon">
        {dot ? <span className="nav-item__dot" style={{ background: dot }} /> : <Icon source={icon} />}
      </span>
      <span className="nav-item-label">{label}</span>
      {end}
      {lockedHint && <span className="nav-item__lock" aria-hidden="true"><Icon source="🔒" size="1em" /></span>}
    </>
  );

  if (lockedHint) {
    return (
      <span className="nav-item nav-item--locked flex items-center" aria-disabled="true" title={lockedHint} data-label={label}>
        {body}
      </span>
    );
  }
  return (
    <Link
      href={href}
      onClick={onNavigate}
      className={`nav-item${active ? ' active' : ''} flex items-center`}
      aria-current={active ? 'page' : undefined}
      title={hint ?? label}
      data-label={label}
    >
      {body}
    </Link>
  );
}
