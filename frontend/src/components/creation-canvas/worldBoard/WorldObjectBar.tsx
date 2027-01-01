// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useRef } from 'react';
import { useTranslations } from 'next-intl';
import { IconBar } from '@builderforce/design-system/react';
import { useBoardCamera } from '../boardCamera';
import { useCanvasDrawingSlice, useCanvasLiveSlice, useCanvasPanelsSlice, useCanvasViewSlice } from '../canvasBoardSlices';
import { useCanvasSync } from '../canvasRuntimeContext';
import { useSessionDockSlice } from '../chrome/canvasSessionSlices';
import { readDrawingPreferences } from '../drawingPreferences';
import { useGroundOnStage } from '../stage/useGroundOnStage';
import styles from './worldObjectBar.module.css';

/** The picker's width plus a margin: it opens over the bar, never off screen. */
const PICKER_CLEARANCE = 412;
const PICKER_TOP = 72;
const EDGE = 12;

/**
 * THE BAR OVER THE WORLD'S GROUND: put an object down, select several, draw, and see it all. Drawn only while the ground itself is
 * what is being worked on, and steps aside for the pen's own tray, for a presentation, and on a phone for an open panel.
 */
export function WorldObjectBar() {
  const t = useTranslations('creationCanvas.worldBar');
  const row = useRef<HTMLDivElement>(null);
  const onGround = useGroundOnStage();
  const camera = useBoardCamera();
  const { cardsEditable } = useCanvasSync();
  const { phoneViewport } = useCanvasViewSlice();
  const { presentMode } = useCanvasLiveSlice();
  const { openCardId, dockPanel } = useSessionDockSlice();
  const { objectPickerOpen, setObjectPicker, setNodePanel } = useCanvasPanelsSlice();
  const { drawing, setDrawing, canvasGesture, setCanvasGesture } = useCanvasDrawingSlice();
  if (!onGround || drawing || presentMode || (phoneViewport && (openCardId || dockPanel))) return null;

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
  };
  const looks: Record<string, () => void> = {
    fit: () => camera()?.fit(),
    map: () => { camera()?.fromAbove?.(); camera()?.fit(); },
  };
  return <div ref={row} className={styles.bar} data-testid="world-object-bar" data-tour="creation-object-palette">
    <IconBar
      label={t('label')} mode="toggle" value={objectPickerOpen ? 'add' : canvasGesture === 'select' ? 'select' : null} onPick={(id) => tools[id]?.()}
      items={[
        ...(cardsEditable ? [{ id: 'add', label: t('add'), icon: 'add-object', data: { 'data-testid': 'canvas-quick-add' } }] : []),
        { id: 'select', label: t('select'), icon: 'marquee-select' },
        ...(cardsEditable ? [{ id: 'draw', label: t('draw'), icon: 'draw' }] : []),
      ]}
    />
    <IconBar label={t('look')} mode="actions" value={null} onPick={(id) => looks[id]?.()} items={[{ id: 'fit', label: t('fit'), icon: 'fit-view', data: { 'data-testid': 'canvas-view-fit' } }, { id: 'map', label: t('map'), icon: 'minimap' }]} />
  </div>;
}
