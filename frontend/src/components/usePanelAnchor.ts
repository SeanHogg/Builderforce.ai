// No `'use client'`: exports a hook, not a component (the `domainExtras.tsx` rule).

import { useEffect, type CSSProperties } from 'react';
import { anchoredPanelWidth, isPanelAnchored } from '@/lib/panelGeometry';
import { useWidthChoiceExists } from './panelWidthControl';

export interface PanelAnchor {
  /** The panel sits beside something (the Brain dock) instead of over it. */
  anchored: boolean;
  /** Drawer geometry overrides while anchored; `null` leaves the drawer as the caller sized it. */
  drawerStyle: CSSProperties | null;
  /** The scrim covers only the stage right of the anchor. */
  scrimStyle: CSSProperties | null;
}

/**
 * Anchoring, as DATA: the owner of a panel says where its left edge may sit
 * (`anchorStart`, a CSS length — e.g. the Brain dock's right edge) and this decides
 * whether that holds right now. Anchored: the drawer's left edge sits there, `sheet`
 * is capped and `wide` takes the rest of the stage. Not anchored (no anchor given,
 * `full`, a phone, or a raw CSS width): returns nothing, and the drawer is exactly
 * what it always was — which is what every other consumer of `SlideOutPanel` gets.
 *
 * `onAnchoredChange` reports the decision so a sibling that must keep the thing
 * beside the panel interactive (the stage and its Brain dock) can follow it.
 */
export function usePanelAnchor({ open, anchorStart, width, onAnchoredChange }: {
  open: boolean;
  anchorStart: string | undefined;
  width: string;
  onAnchoredChange: ((anchored: boolean) => void) | undefined;
}): PanelAnchor {
  const wideViewport = useWidthChoiceExists();
  const anchored = open && isPanelAnchored({ anchorStart, width, wideViewport });

  useEffect(() => {
    if (!onAnchoredChange) return undefined;
    onAnchoredChange(anchored);
    return () => onAnchoredChange(false);
  }, [anchored, onAnchoredChange]);

  if (!anchored || !anchorStart) return { anchored: false, drawerStyle: null, scrimStyle: null };
  return {
    anchored: true,
    drawerStyle: { left: anchorStart, right: 'auto', width: anchoredPanelWidth(width === 'sheet' ? 'sheet' : 'wide', anchorStart) },
    scrimStyle: { left: anchorStart },
  };
}
