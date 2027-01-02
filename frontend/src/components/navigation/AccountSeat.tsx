import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';
import { useShownRoute } from '@/lib/canvas/worldAddress';
import { useAtAccount } from '@/lib/canvas/worldTown';
import { useNavPlaces } from '@/lib/destinations/useNavPlaces';
import { findActivePlace } from '@/lib/navPlaces';
import { hasWorldHeader } from '@/lib/workbenchPolicy';
import { AccountMenu } from '@/components/account/AccountMenu';
import { AccountPlaces } from '@/components/account/AccountPlaces';
import { GuestAccountMenu } from '@/components/account/GuestAccountMenu';
import UsageMeter from '@/components/UsageMeter';
import { HelpMenu } from './HelpMenu';
import { RailTop } from './RailTop';
import { useWorldDoor } from './useWorldDoor';

/** What the rail has beside Account and a phone's bar has no room for: New (the World's header has its own), Search and Help. */
function PhoneRows({ close }: { close: () => void }) {
  const shown = useShownRoute();
  return (
    <div className="account-menu__section">
      <RailTop withNew={!hasWorldHeader(shown)} onNavigate={close} />
      <HelpMenu row onNavigate={close} />
    </div>
  );
}

/** The person is in My account. Its places are told apart by their path alone, so no query is read. */
function useInAccount(pathname: string): boolean {
  const { groups, places } = useNavPlaces();
  const { group, place } = findActivePlace(pathname, '', groups, places);
  return useAtAccount(pathname, useWorldDoor().onWorld, (place?.stage ?? group?.stage) === 'admin');
}

/**
 * THE Account control of the menu, in the rail's foot and at the end of the phone's bar: the ONE account menu with the account's own
 * places and usage in it; signed out, the same control says so and offers sign-in. A new page closes it. It is the
 * menu's current item while the person is in My account.
 */
export function AccountSeat({ variant, plan, onNavigate }: { variant: 'rail' | 'bar'; plan?: ReactNode; onNavigate?: (() => void) | undefined }) {
  const pathname = usePathname() || '';
  const { isAuthenticated } = useAuth();
  const current = useInAccount(pathname);
  const more = variant === 'bar' ? (close: () => void) => <PhoneRows close={close} /> : undefined;
  return isAuthenticated
    ? <AccountMenu key={pathname} variant={variant} current={current} plan={plan} extras={<><AccountPlaces /><UsageMeter /></>} more={more} onNavigate={onNavigate} />
    : <GuestAccountMenu key={`guest:${pathname}`} variant={variant} current={current} more={more} onNavigate={onNavigate} />;
}
