// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useEscapeLayer } from '@/lib/escapeLayers';
import shellStyles from '../CreationCanvas.module.css';
import { ObjectPanelOpenContext } from './objectPanelOpen';
import { useKeepAliveSlot } from './useKeepAliveSlot';
import styles from './objectHost.module.css';

export interface ObjectKeepAliveProps {
  /** The object surface is the one on screen. */
  open: boolean;
  /** The World object panel's page frame (`ObjectViewModel.bodySlot`), or null while no panel shows it. */
  slot: HTMLElement | null;
  /** Esc closes the panel back to the world (one layer of the canvas's ONE Escape stack); the object keeps running. */
  onClose: () => void;
  /** The object's surface — mounted on first open and kept mounted after it. */
  children: ReactNode;
}

/**
 * The web host's half of OBJECT MODE. The World's shared `ObjectPanel` draws the panel (header, readings, address row, foot)
 * and hands its page frame back as `slot`; this keeps the object's surface alive and lays it over that frame.
 *
 * Collapsed until opened: nothing is mounted (so nothing runs) before the first open. After that the surface stays mounted in
 * ONE parent (`useKeepAliveSlot`): panel, full screen, resize and closed only re-position it, so an <iframe> never reloads and
 * closing the panel returns to the world with the site still running.
 */
export function ObjectKeepAlive({ open, slot, onClose, children }: ObjectKeepAliveProps) {
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  const { host, parkRef } = useKeepAliveSlot(`${shellStyles.canvasPortal} ${styles.host}`, open ? slot : null);
  useEscapeLayer(open && slot !== null, onClose, 'beside');
  return (
    <>
      <div ref={parkRef} className={styles.park} data-testid="object-panel-park" />
      {opened && host ? createPortal(<ObjectPanelOpenContext.Provider value={open}>{children}</ObjectPanelOpenContext.Provider>, host) : null}
    </>
  );
}
