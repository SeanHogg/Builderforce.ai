/**
 * A page's own sub-views, as one row of links (PRD 21 §3.4).
 *
 * The look, the keyboard and the sideways scrolling are `<IconBar>`'s, so a page's
 * inner tabs read exactly like the place header above them. This adds the two things
 * a page needs on top: it decides its own VISIBILITY (a single item is not a choice,
 * so it renders nothing) and it maps a LOCKED destination to a disabled item that
 * says why, rather than one that disappears (§2.6 rule 7).
 */

import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import { IconBar } from '@builderforce/design-system/react';

export interface IndexItem {
  /** Stable id used for the active comparison ('' = a destination's default view). */
  id: string;
  label: string;
  icon?: string;
  href: string;
  /** Optional caption drawn before the first item of each group ("You" vs
   *  "Workspace" in Settings) — grouped by the question a person is asking. */
  group?: string;
  /** Count badge, e.g. open tickets on a tab. */
  badge?: ReactNode;
  /** Visible and disabled, with `lockedReason` as its title. */
  locked?: boolean;
  lockedReason?: string;
}

export function DestinationIndex({ items, activeId, ariaLabel, style }: {
  items: IndexItem[];
  activeId: string;
  ariaLabel: string;
  style?: CSSProperties;
}) {
  if (items.length <= 1) return null;

  return (
    <div className="destination-index" style={style}>
      <IconBar
        label={ariaLabel}
        value={activeId}
        linkAs={Link}
        items={items.map(({ locked, lockedReason, ...item }) => ({ ...item, disabled: locked, title: locked ? lockedReason : undefined }))}
      />
    </div>
  );
}

export default DestinationIndex;
