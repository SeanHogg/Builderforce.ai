// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useState, type ReactNode } from 'react';
import { useFollowSlot } from './useFollowSlot';
import styles from './objectHost.module.css';

export interface BoardPanelFrameProps {
  /** The World object panel's page frame while the Board is open in it; null while the board is not shown in the panel. */
  slot: HTMLElement | null;
  /** The ONE board (React Flow), mounted once for the canvas's life. */
  children: ReactNode;
}

/**
 * THE BOARD IN THE WORLD'S OBJECT PANEL. The board is the React Flow tree the stage keeps mounted whatever surface is up (its
 * viewport, selection and every node's state survive). Opened from the World it is not mounted again in the panel: this frame —
 * its one parent, never moved, so it stays inside the stage and every stylesheet rule keyed on the stage's `data-view` still
 * reaches it — is laid over the panel's empty page frame (`useFollowSlot`), so panel, full screen and resize only re-position
 * it. With no slot it is released to its own box, filling the stage under whatever the stage draws over it.
 */
export function BoardPanelFrame({ slot, children }: BoardPanelFrameProps) {
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
  useFollowSlot(frame, slot, 'release');
  return <div ref={setFrame} className={styles.boardFrame} data-in-panel={slot ? 'true' : undefined} data-testid="canvas-board-frame">{children}</div>;
}
