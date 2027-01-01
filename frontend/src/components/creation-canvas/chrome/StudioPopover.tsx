// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { AnchoredPopover } from '@/components/ui/AnchoredPopover';
import { useMenuFocus } from '@/components/ui/useMenuFocus';
import { useCanvasPhase } from '../phase/CanvasPhaseContext';
import shellStyles from '../CreationCanvas.module.css';
import styles from '../styles/studioHeader.module.css';

const FIRST_CONTROL = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled)';

export interface StudioPopoverProps {
  /** The trigger's accessible name, tooltip and the panel's own name. */
  label: string;
  /** What the trigger shows. */
  trigger: ReactNode;
  /** Extra trigger attribute the stylesheet reads (`data-tone`). */
  tone?: 'ok' | 'error';
  children: (close: () => void) => ReactNode;
  /** Which edge of the trigger the panel lines up with. */
  align?: 'start' | 'end';
  dismissible?: boolean;
  /** Controlled: the caller opens it too (the project picker answers the World's `pop:proj`). Absent ⇒ the popover keeps its own state. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/**
 * A header control that opens a panel. Positioning and dismissal are `AnchoredPopover`'s;
 * this adds the trigger, the keyboard (`useMenuFocus`) and carries the canvas palette (and the phase hue) across the portal.
 */
export function StudioPopover({ label, trigger, tone, children, align = 'end', dismissible = true, open: openProp, onOpenChange }: StudioPopoverProps) {
  const anchorRef = useRef<HTMLButtonElement | null>(null);
  const [ownOpen, setOwnOpen] = useState(false);
  const open = openProp ?? ownOpen;
  const setOpen = useCallback((next: boolean) => (onOpenChange ?? setOwnOpen)(next), [onOpenChange]);
  const close = useCallback(() => setOpen(false), [setOpen]);
  const layerRef = useRef<HTMLDivElement | null>(null);
  useMenuFocus(open, layerRef, anchorRef, FIRST_CONTROL, dismissible ? close : undefined);
  const phase = useCanvasPhase()?.phase;
  return <>
    <button
      ref={anchorRef}
      type="button"
      className={styles.pill}
      data-tone={tone}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label={label}
      title={label}
      onClick={() => setOpen(!open)}
    >
      {trigger}
    </button>
    <AnchoredPopover
      open={open}
      anchorRef={anchorRef}
      layerRef={layerRef}
      onDismiss={dismissible ? close : undefined}
      align={align}
      role="dialog"
      aria-label={label}
      data-phase={phase}
      className={`${shellStyles.canvasPortal} ${styles.popover}`}
    >
      {children(close)}
    </AnchoredPopover>
  </>;
}
