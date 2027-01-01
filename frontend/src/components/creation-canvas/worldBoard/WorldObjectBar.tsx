// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { IconBar } from '@builderforce/design-system/react';
import { observeResizeOnAnimationFrame } from '@/lib/observeResize';
import { useBoardCamera } from '../boardCamera';
import { useCanvasDrawingSlice, useCanvasLiveSlice, useCanvasPanelsSlice, useCanvasViewSlice } from '../canvasBoardSlices';
import { useCanvasSync } from '../canvasRuntimeContext';
import { readDrawingPreferences } from '../drawingPreferences';
import { useGroundOnStage } from '../stage/useGroundOnStage';
import { usePhoneGroundCovered } from '../stage/usePhoneGroundCovered';
import styles from './worldObjectBar.module.css';

/** The picker's width plus a margin: it opens over the bar, never off screen. */
const PICKER_CLEARANCE = 412;
const PICKER_TOP = 72;
const EDGE = 12;

/** While the timeline is out on a phone, its real height on the shell (`--world-foot`): a recorded time adds rows, and they wrap. */
function useTimelineHeight(bar: RefObject<HTMLElement | null>, out: boolean) {
  useLayoutEffect(() => {
    const shell = out ? bar.current?.closest<HTMLElement>('[data-canvas-shell]') : null;
    const timeline = shell?.querySelector<HTMLElement>('.aw-timeline');
    if (!shell || !timeline) return undefined;
    const publish = () => shell.style.setProperty('--world-foot', `${timeline.offsetHeight}px`);
    publish();
    const stop = observeResizeOnAnimationFrame(timeline, publish);
    return () => { stop(); shell.style.removeProperty('--world-foot'); };
  }, [bar, out]);
}

/**
 * THE BAR OVER THE WORLD'S GROUND: put an object down, select several, draw, and see it all. Drawn only while the ground itself is
 * what is being worked on, and steps aside for the pen's own tray, for a presentation, and on a phone for an open panel.
 * On a phone it also holds the one icon that brings out the questions and the timeline, folded so the World has their rows
 * (`data-tools`, read by `worldObjectBar.module.css`).
 */
export function WorldObjectBar() {
  const t = useTranslations('creationCanvas.worldBar');
  const row = useRef<HTMLDivElement>(null);
  const onGround = useGroundOnStage();
  const camera = useBoardCamera();
  const { cardsEditable } = useCanvasSync();
  const covered = usePhoneGroundCovered();
  const { presentMode } = useCanvasLiveSlice();
  const { objectPickerOpen, setObjectPicker, setNodePanel } = useCanvasPanelsSlice();
  const { drawing, setDrawing, canvasGesture, setCanvasGesture } = useCanvasDrawingSlice();
  const { phoneViewport } = useCanvasViewSlice();
  const [toolsOut, setToolsOut] = useState(false);
  const shown = onGround && !drawing && !presentMode && !covered;
  useTimelineHeight(row, shown && phoneViewport && toolsOut);
  if (!shown) return null;

  const add = () => {
    if (objectPickerOpen) { setObjectPicker(null); return; }
    const middle = row.current?.getBoundingClientRect();
    const x = (middle ? middle.left + middle.width / 2 : window.innerWidth / 2) - PICKER_CLEARANCE / 2;
    setNodePanel(null);
    setObjectPicker({ anchor: { x: Math.min(Math.max(EDGE, x), Math.max(EDGE, window.innerWidth - PICKER_CLEARANCE)), y: PICKER_TOP } });
  };
  /** Marks are drawn true from straight above. */
  const draw = () => { camera()?.fromAbove?.(); setDrawing(readDrawingPreferences()); };
  const tools: Record<string, () => void> = {
    add, draw,
    select: () => setCanvasGesture((current) => (current === 'select' ? 'pan' : 'select')),
    tools: () => setToolsOut((out) => !out),
  };
  const looks: Record<string, () => void> = {
    fit: () => camera()?.fit(),
    map: () => { camera()?.fromAbove?.(); camera()?.fit(); },
  };
  return <div ref={row} className={styles.bar} data-tools={phoneViewport ? (toolsOut ? 'open' : 'folded') : undefined} data-testid="world-object-bar" data-tour="creation-object-palette">
    <IconBar
      label={t('label')} mode="toggle" value={null} onPick={(id) => tools[id]?.()}
      items={[
        ...(cardsEditable ? [{ id: 'add', label: t('add'), icon: 'add-object', pressed: objectPickerOpen, data: { 'data-testid': 'canvas-quick-add' } }] : []),
        { id: 'select', label: t('select'), icon: 'marquee-select', pressed: canvasGesture === 'select' },
        ...(cardsEditable ? [{ id: 'draw', label: t('draw'), icon: 'draw' }] : []),
        ...(phoneViewport ? [{ id: 'tools', label: t('tools'), icon: 'menu', pressed: toolsOut, data: { 'data-testid': 'world-tools' } }] : []),
      ]}
    />
    <IconBar label={t('look')} mode="actions" value={null} onPick={(id) => looks[id]?.()} items={[{ id: 'fit', label: t('fit'), icon: 'fit-view', data: { 'data-testid': 'canvas-view-fit' } }, { id: 'map', label: t('map'), icon: 'minimap' }]} />
  </div>;
}
