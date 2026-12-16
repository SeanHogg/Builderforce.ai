// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useCallback, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import { PanelCloseButton } from '@/components/PanelCloseButton';
import { useEscapeLayer } from '@/lib/escapeLayers';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { useContributedSurfaceActions } from '../canvasSurfaceActions';
import shellStyles from '../CreationCanvas.module.css';
import { ObjectPanelActions, ObjectPanelViewActions } from './ObjectPanelActions';
import { ObjectPanelOpenContext } from './objectPanelOpen';
import { useKeepAliveSlot } from './useKeepAliveSlot';
import { useObjectPanelTabs } from './useObjectPanelTabs';
import styles from './CanvasObjectPanel.module.css';

export interface CanvasObjectPanelProps {
  /** The object surface is the one on screen. */
  open: boolean;
  target?: HTMLDivElement | null;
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
 * slide-out panel, wide and resizable, over the still-visible world. Laid out as the Agent World
 * mockup's object panel (3403-3433):
 *   - ONE compact header: the name and its kind tag, the readings (Preview · Code), the ONE Play/Stop,
 *     Publish, Full screen and the X;
 *   - ONE address row (the live address with Open in a new tab, the device size and Select to edit);
 *   - the page, edge to edge;
 *   - the foot: Problems (n) and Terminal, and the note that the world stays live behind the panel.
 * The drawer's own edge resizes it (`LeftDrawer`); the slot leaves that edge uncovered by the kept-alive page.
 *
 * Collapsed until opened: nothing is mounted (so nothing runs) before the first open. After
 * that the surface stays mounted (`useKeepAliveSlot`), so closing the panel returns to the
 * world with the site still running.
 */
export function CanvasObjectPanel({ target, open, onClose, title, setSurface, children }: CanvasObjectPanelProps) {
  const t = useTranslations('creationCanvas.objectPanel');
  const [opened, setOpened] = useState(open);
  const [previousOpen, setPreviousOpen] = useState(open);
  const { host, parkRef, slotRef } = useKeepAliveSlot(`${shellStyles.canvasPortal} ${styles.host}`);
  const { controls, foot, kind, status, runControl, publish, previewToolbar, liveUrl } = useContributedSurfaceActions();
  const tabs = useObjectPanelTabs(setSurface);
  // FULL SCREEN: the kept-alive host is NEVER re-parented (that would reload an <iframe>); it stays in its one parent and is only re-positioned (CSS) over the full-screen layer's slot instead of the panel's.
  const [fullscreen, setFullscreen] = useState(false);
  const exitFullscreen = useCallback(() => setFullscreen(false), []);
  const toggleFullscreen = useCallback(() => setFullscreen((current) => !current), []);
  if (open !== previousOpen) {
    setPreviousOpen(open);
    if (open) setOpened(true);
    else setFullscreen(false);
  }
  useEscapeLayer(open && fullscreen, exitFullscreen);
  const actions = <ObjectPanelActions status={status} runControl={runControl} publish={publish} />;
  // Open in a new tab sits in the address row when there is one (the preview toolbar has it), else beside Full screen.
  const viewActions = (inToolbar: boolean) => <ObjectPanelViewActions liveUrl={liveUrl} showOpenTab={!inToolbar} fullscreen={fullscreen} onToggleFullscreen={toggleFullscreen} />;
  const footBody = foot ?? controls;
  const panel = (<section role="dialog" aria-label={title} style={{ position: 'relative', left: 0, width: '100%' }} className={`${shellStyles.canvasPortal} ${styles.body}`} data-testid="canvas-object-panel">
        <header className={styles.objectHeader}>
          <span className={styles.objectTitle}>
            <strong title={title}>{title}</strong>
            {kind ? <span className={styles.kindTag} data-testid="object-panel-kind">{kind}</span> : null}
          </span>
          {tabs.tabs && <nav className={styles.readings} aria-label={t('readingsLabel')} data-testid="object-panel-readings">{tabs.tabs.map(tab =>
            <button type="button" key={tab.id} aria-pressed={tab.id === tabs.activeTabId} onClick={() => tabs.onTabChange(tab.id)}>{tab.label}</button>)}</nav>}
          {!fullscreen && actions}
          {!fullscreen && viewActions(Boolean(previewToolbar))}
          <PanelCloseButton onClose={onClose} />
        </header>
        {!fullscreen && previewToolbar && <div className={styles.objectToolbar}>{previewToolbar}</div>}
        {fullscreen ? <div className={styles.slot} /> : <div ref={slotRef} className={styles.slot} data-testid="object-panel-slot" />}
        <footer className={styles.foot} data-testid="object-panel-foot">
          {footBody}
          <span className={styles.footNote} data-testid="object-panel-note">{t('worldNote')}</span>
        </footer>
      </section>);
  useEscapeLayer(open && !fullscreen && (Boolean(target) || target === undefined), onClose);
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
            {viewActions(Boolean(previewToolbar))}
          </header>
          <div ref={slotRef} className={styles.slot} />
        </div>,
        document.body,
      ) : null}
      {open && (target ? createPortal(panel, target) : target === undefined ? panel : null)}
    </>
  );
}
