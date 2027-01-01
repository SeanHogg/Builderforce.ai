import type { ReactNode } from 'react';
import { PlanName } from '@/components/account/AccountPlaces';
import { LegalStrip } from '@/components/legal/LegalStrip';
import { AccountSeat } from './AccountSeat';
import { HelpMenu } from './HelpMenu';

/**
 * THE BOTTOM OF THE RAIL — pinned there by its own `margin-top:auto` (see
 * `.nav-rail-bottom`), not trailing the towns. The leftover height is the
 * margin BETWEEN the scroll area and this cluster, so neither box stretches.
 *
 * Account (`AccountSeat`), then the foot: copyright and version in the open menu, Help, and
 * whatever opens and closes the menu.
 */
export function RailBottom({ collapsed, toggle, onNavigate }: { collapsed: boolean; toggle?: ReactNode; onNavigate?: (() => void) | undefined }) {
  return (
    <div className="nav-rail-bottom">
      <AccountSeat variant="rail" plan={!collapsed && <PlanName />} onNavigate={onNavigate} />

      <div className="nav-foot">
        {!collapsed && <LegalStrip className="nav-foot__text" />}
        <HelpMenu onNavigate={onNavigate} />
        {toggle}
      </div>
    </div>
  );
}
