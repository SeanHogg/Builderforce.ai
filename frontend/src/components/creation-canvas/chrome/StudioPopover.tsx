// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { AnchoredPopover } from '@/components/ui/AnchoredPopover';
import { useCanvasPhase } from '../phase/CanvasPhaseContext';
import shellStyles from '../CreationCanvas.module.css';
import styles from '../styles/studioHeader.module.css';

export interface StudioPopoverProps {
  /** The trigger's accessible name, tooltip and the panel's own name. */
  label: string;
  /** What the trigger shows. */
  trigger: ReactNode;
  /** Extra trigger attribute the stylesheet reads (`data-tone`). */
  tone?: 'ok' | 'error' | 'next';
  children: (close: () => void) => ReactNode;
  /** Which edge of the trigger the panel lines up with. */
  align?: 'start' | 'end';
  dismissible?: boolean;
}

/**
 * A header control that opens a panel. Positioning and dismissal are `AnchoredPopover`'s;
 * this adds the trigger and carries the canvas palette (and the phase hue) across the portal.
 */
export function StudioPopover({ label, trigger, tone, children, align = 'end', dismissible = true }: StudioPopoverProps) {
  const anchorRef = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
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
      onClick={() => setOpen((value) => !value)}
    >
      {trigger}
    </button>
    <AnchoredPopover
      open={open}
      anchorRef={anchorRef}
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
