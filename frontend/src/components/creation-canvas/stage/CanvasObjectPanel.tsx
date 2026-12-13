// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { SlideOutPanel } from '@/components/SlideOutPanel';
import { useEscapeLayer } from '@/lib/escapeLayers';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { useContributedSurfaceActions } from '../canvasSurfaceActions';
import shellStyles from '../CreationCanvas.module.css';
import { ObjectPanelActions } from './ObjectPanelActions';
import { ObjectPanelOpenContext } from './objectPanelOpen';
import { useKeepAliveSlot } from './useKeepAliveSlot';
import { useObjectPanelTabs } from './useObjectPanelTabs';
import styles from './CanvasObjectPanel.module.css';

export interface CanvasObjectPanelProps {
  /** The object surface is the one on screen. */
  open: boolean;
  /** The panel's X (and Esc) — closes the panel back to the world; the object keeps running. */
  onClose: () => void;
  /** The open site's name. */
  title: string;
  /** Where "the Preview / Code / Data tab" goes (the same switch the view bar uses). */
  setSurface: (surface: CanvasSurfaceId) => void;
  /** The object's surface — mounted on first open and kept mounted after it. */
  children: ReactNode;
}

/**
 * OBJECT MODE — a website, app, game or other runnable creation opened in the ONE left
 * slide-out panel, wide and resizable, over the still-visible world. Opening an object never
 * replaces the world, and the object's controls live here in the panel's header (its ONE
 * Play/Stop, Publish, its readings as tabs) with Files / Terminal at its foot — not in the
 * global header.
 *
 * Collapsed until opened: nothing is mounted (so nothing runs) before the first open. After
 * that the surface stays mounted (`useKeepAliveSlot`), so closing the panel returns to the
 * world with the site still running.
 */
export function CanvasObjectPanel({ open, onClose, title, setSurface, children }: CanvasObjectPanelProps) {
  const [opened, setOpened] = useState(open);
  useEffect(() => { if (open) setOpened(true); }, [open]);
  const { host, parkRef, slotRef } = useKeepAliveSlot(`${shellStyles.canvasPortal} ${styles.host}`);
  const { controls, status, runControl, publish, previewToolbar, liveUrl } = useContributedSurfaceActions();
  const tabs = useObjectPanelTabs(setSurface);
  // FULL SCREEN: the kept-alive host is NEVER re-parented (that would reload an <iframe>); it stays in its one parent and is only re-positioned (CSS) over the full-screen layer's slot instead of the panel's.
  const [fullscreen, setFullscreen] = useState(false);
  const exitFullscreen = useCallback(() => setFullscreen(false), []);
  const toggleFullscreen = useCallback(() => setFullscreen((current) => !current), []);
  useEffect(() => { if (!open) setFullscreen(false); }, [open]);
  useEscapeLayer(open && fullscreen, exitFullscreen);
  const actions = <ObjectPanelActions status={status} runControl={runControl} publish={publish} liveUrl={liveUrl} fullscreen={fullscreen} onToggleFullscreen={toggleFullscreen} />;
  return (
    <>
      <div ref={parkRef} className={styles.park} data-testid="object-panel-park" />
      {opened && host ? createPortal(<ObjectPanelOpenContext.Provider value={open}>{children}</ObjectPanelOpenContext.Provider>, host) : null}
      {open && fullscreen ? createPortal(
        <div className={`${shellStyles.canvasPortal} ${styles.fullscreen}`} role="dialog" aria-modal="true" aria-label={title} data-testid="object-panel-fullscreen-layer">
          <header className={styles.fullscreenBar}>
            <span className={styles.fullscreenTitle}>{title}</span>
            <div className={styles.fullscreenToolbar}>{previewToolbar}</div>
            {actions}
          </header>
          <div ref={slotRef} className={styles.slot} />
        </div>,
        document.body,
      ) : null}
      <SlideOutPanel
        open={open}
        onClose={onClose}
        side="left"
        width="wide"
        widthStorageKey="canvas-object-panel"
        title={title}
        {...(tabs.tabs ? { tabs: tabs.tabs, activeTabId: tabs.activeTabId, onTabChange: tabs.onTabChange } : {})}
        headerCenter={fullscreen ? undefined : previewToolbar}
        headerActions={fullscreen ? undefined : actions}
      >
        <div className={`${shellStyles.canvasPortal} ${styles.body}`} data-testid="canvas-object-panel">
          {fullscreen ? <div className={styles.slot} /> : <div ref={slotRef} className={styles.slot} />}
          {controls ? <footer className={styles.foot} data-testid="object-panel-foot">{controls}</footer> : null}
        </div>
      </SlideOutPanel>
    </>
  );
}
