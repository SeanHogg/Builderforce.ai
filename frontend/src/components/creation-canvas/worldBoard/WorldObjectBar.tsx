// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { IconBar, type IconBarItem } from '@builderforce/design-system/react';
import { observeResizeOnAnimationFrame } from '@/lib/observeResize';
import { useBoardCamera } from '../boardCamera';
import { useCanvasDrawingSlice, useCanvasLiveSlice, useCanvasPanelsSlice, useCanvasViewSlice } from '../canvasBoardSlices';
import { useCanvasSync } from '../canvasRuntimeContext';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useSessionActionItems } from '../chrome/useSessionActionItems';
import { readDrawingPreferences } from '../drawingPreferences';
import { useGroundOnStage } from '../stage/useGroundOnStage';
import { usePhoneGroundCovered } from '../stage/usePhoneGroundCovered';
import { WorldBoardMenu } from './WorldBoardMenu';
import { WorldToolsMenu } from './WorldToolsMenu';
import look from './worldBarLook.module.css';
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
 * THE BAR OVER THE WORLD'S GROUND: put an object down, select several, draw, undo and redo, run and present the session, its other
 * tools in a menu (`WorldToolsMenu`), and see it all. Drawn only while the ground itself is what is being worked on, and steps aside
 * for the pen's own tray, for a presentation, and on a phone for an open panel.
 * On a phone it also holds the one icon that brings out the questions and the timeline, folded so the World has their rows
 * (`data-tools`, read by `worldObjectBar.module.css`).
 * `hosted`: the host draws the World and places this bar in it (`BoardWorld.session.tools`); there is nothing to fold there.
 */
export function WorldObjectBar({ hosted = false }: { hosted?: boolean }) {
  const t = useTranslations('creationCanvas.worldBar');
  const row = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const onGround = useGroundOnStage();
  const camera = useBoardCamera();
  const { cardsEditable } = useCanvasSync();
  const { canEdit } = useCanvasSessionFacts();
  const sessionItems = useSessionActionItems();
  const covered = usePhoneGroundCovered();
  const { presentMode } = useCanvasLiveSlice();
  const { objectPickerOpen, setObjectPicker, setNodePanel } = useCanvasPanelsSlice();
  const { drawing, setDrawing, canvasGesture, setCanvasGesture } = useCanvasDrawingSlice();
  const { phoneViewport } = useCanvasViewSlice();
  const [toolsOut, setToolsOut] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const folds = phoneViewport && !hosted;
  const shown = onGround && !drawing && !presentMode && !covered;
  useTimelineHeight(row, shown && folds && toolsOut);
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
  const acts: Record<string, () => void> = {
    add, draw,
    select: () => setCanvasGesture((current) => (current === 'select' ? 'pan' : 'select')),
    tools: () => setToolsOut((out) => !out),
    menu: () => setMenuOpen((open) => !open),
    fit: () => camera()?.fit(),
    map: () => { camera()?.fromAbove?.(); camera()?.fit(); },
  };
  const session = [...(canEdit ? sessionItems(['undo', 'redo']) : []), ...sessionItems(['run', 'present'])];
  const menu: IconBarItem = { id: 'menu', label: t('toolsMenu'), icon: 'tools', shown: true, expands: true, buttonRef: menuButton, data: { 'data-testid': 'world-tools-button' } };
  return <div ref={row} className={`${look.look} ${hosted ? look.hosted : styles.bar}`} data-tools={folds ? (toolsOut ? 'open' : 'folded') : undefined} data-testid="world-object-bar" data-tour="creation-object-palette">
    {/* ONE row, so one Tab stop and the arrow keys reach every icon in it. */}
    <IconBar
      label={t('label')} mode="actions" value={menuOpen ? 'menu' : null} onPick={(id) => acts[id]?.()}
      items={[
        ...(cardsEditable ? [{ id: 'add', label: t('add'), icon: 'add-object', shown: true, pressed: objectPickerOpen, data: { 'data-testid': 'canvas-quick-add' } }] : []),
        { id: 'select', label: t('select'), icon: 'marquee-select', pressed: canvasGesture === 'select' },
        ...(cardsEditable ? [{ id: 'draw', label: t('draw'), icon: 'draw' }] : []),
        ...(phoneViewport ? [] : [...session, menu]),
        ...(folds ? [{ id: 'tools', label: t('tools'), icon: 'menu', pressed: toolsOut, data: { 'data-testid': 'world-tools' } }] : []),
        { id: 'fit', label: t('fit'), icon: 'fit-view', data: { 'data-testid': 'canvas-view-fit' } },
        { id: 'map', label: t('map'), icon: 'minimap' },
        // A phone keeps its first six icons in sight, and the row scrolls to these.
        ...(phoneViewport ? [menu, ...session] : []),
      ]}
    />
    <WorldToolsMenu open={menuOpen} anchorRef={menuButton} onClose={() => setMenuOpen(false)} />
    <WorldBoardMenu anchorRef={menuButton} />
  </div>;
}
