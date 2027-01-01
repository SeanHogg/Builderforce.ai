import Link from 'next/link';
import { Icon } from '@/components/ui/Icon';

/**
 * One row of the rail: an icon, a name and where it leads.
 *
 * Locked is disabled, never hidden (PRD 21 §2.6 rule 7). A visitor with no account
 * sees the whole product's shape — what they cannot do yet reads as "not yet", not
 * as "this product does not do that". A `<span>` rather than a dimmed `<Link>`: an
 * anchor that looks disabled is still followable by keyboard and by middle-click,
 * so the state has to be the element, not a class on it.
 */
export function NavRow({ href, icon, label, active, lockedHint, onNavigate }: {
  href: string;
  icon: string;
  label: string;
  active: boolean;
  /** Set only on a row this visitor cannot open yet: why, as its tooltip. */
  lockedHint?: string | undefined;
  onNavigate?: (() => void) | undefined;
}) {
  const body = (
    <>
      <span className="nav-item-icon"><Icon source={icon} /></span>
      <span className="nav-item-label">{label}</span>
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
      data-label={label}
    >
      {body}
    </Link>
  );
}
