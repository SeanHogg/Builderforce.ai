// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { IconBar, type IconBarItem } from '@builderforce/design-system/react';
import { observeResizeOnAnimationFrame } from '@/lib/observeResize';
import { useBoardCamera } from '../boardCamera';
import { useCanvasActionGroup, type CanvasActions } from '../canvasActionsContext';
import { useCanvasMenusSlice, useCanvasPanelsSlice, useCanvasTemplatesSlice, useCanvasViewSlice } from '../canvasBoardSlices';
import { useCanvasLensScope, useCanvasSync } from '../canvasRuntimeContext';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useSessionActionItems } from '../chrome/useSessionActionItems';
import { useWorldBar } from './useWorldBar';
import { WorldBoardMenu } from './WorldBoardMenu';
import { useSelectedConnection, WorldConnectMenu } from './WorldConnectMenu';
import { WorldStopBar } from './WorldStopBar';
import { WorldToolsMenu } from './WorldToolsMenu';
import { useOfferWorldViews, WorldViewsPopover } from './worldViewsSlot';
import look from './worldBarLook.module.css';
import styles from './worldObjectBar.module.css';

/** The picker's width plus a margin: it opens over the bar, never off screen. */
const PICKER_CLEARANCE = 412;
const PICKER_TOP = 72;
const EDGE = 12;

/** A phone keeps these in sight, in this order, and the row scrolls to the rest. */
const PHONE_ORDER = ['add', 'menu', 'undo', 'redo', 'tools', 'map', 'agents', 'connect', 'views'];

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
 * THE BAR OVER THE WORLD'S GROUND: put an object down, the map, connect two objects, everything else by name (`WorldToolsMenu`, which
 * a selection of several names and heads), the session's agents, the World's views, undo and redo. Over an open surface it keeps all
 * but what acts on the ground. Where it has to be put away (`useWorldBar`) what is still running keeps a Stop (`WorldStopBar`).
 * On a phone it also holds the one icon that brings out the questions and the timeline, folded so the World has their rows
 * (`data-tools`, read by `worldObjectBar.module.css`).
 * `hosted`: the host draws the World and places this bar in it (`BoardWorld.session.tools`); there is nothing to fold there.
 */
export function WorldObjectBar({ hosted = false }: { hosted?: boolean }) {
  const t = useTranslations('creationCanvas');
  const tw = useTranslations('agentWorldShell');
  const row = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const viewsButton = useRef<HTMLButtonElement>(null);
  const { onStage, drawn, ground } = useWorldBar();
  const camera = useBoardCamera();
  const { cardsEditable } = useCanvasSync();
  const { canEdit } = useCanvasSessionFacts();
  const { effectiveSelectedIds: selected } = useCanvasLensScope();
  const sessionItems = useSessionActionItems();
  const connection = useSelectedConnection();
  const asks = connection.ask !== null;
  const connectButton = useRef<HTMLButtonElement>(null);
  const openAgents = (useCanvasActionGroup('brain') as CanvasActions['brain'] | undefined)?.openWorldAgent;
  const { closeMoreMenu } = useCanvasMenusSlice();
  const { setTemplateOpen } = useCanvasTemplatesSlice();
  const { objectPickerOpen, setObjectPicker, setNodePanel } = useCanvasPanelsSlice();
  const { phoneViewport } = useCanvasViewSlice();
  const [toolsOut, setToolsOut] = useState(false);
  const [open, setOpen] = useState<'menu' | 'views' | 'connect' | null>(null);
  const hasViews = useOfferWorldViews(drawn, () => setOpen('views'));
  const folds = phoneViewport && !hosted;
  useTimelineHeight(row, drawn && folds && toolsOut);
  // A menu goes with its bar, and does not come back with it.
  useEffect(() => { if (!drawn) setOpen(null); }, [drawn]);
  // So does the question of which way out, once other objects are selected.
  useEffect(() => { if (!asks) setOpen((now) => (now === 'connect' ? null : now)); }, [asks]);
  if (!onStage) return null;
  if (!drawn) return <WorldStopBar barDrawn={false} />;

  const add = () => {
    if (objectPickerOpen) { setObjectPicker(null); return; }
    const middle = row.current?.getBoundingClientRect();
    const x = (middle ? middle.left + middle.width / 2 : window.innerWidth / 2) - PICKER_CLEARANCE / 2;
    setNodePanel(null);
    setObjectPicker({ anchor: { x: Math.min(Math.max(EDGE, x), Math.max(EDGE, window.innerWidth - PICKER_CLEARANCE)), y: PICKER_TOP } });
  };
  const toggle = (which: 'menu' | 'views' | 'connect') => () => {
    // One menu at a time: the board's own hangs on the same button.
    closeMoreMenu();
    setTemplateOpen(false);
    setOpen((now) => (now === which ? null : which));
  };
  const chosen = ground && selected.length > 1;
  const items: IconBarItem[] = [
    ...(ground && cardsEditable ? [{ id: 'add', label: t('worldBar.add'), icon: 'add-object', shown: true, pressed: objectPickerOpen, run: add, data: { 'data-testid': 'canvas-quick-add' } }] : []),
    ...(ground ? [{ id: 'map', label: t('worldBar.map'), icon: 'minimap', run: () => { camera()?.fromAbove?.(); camera()?.fit(); } }] : []),
    ...(ground && connection.offered ? [{ id: 'connect', label: t('outlineAct.connect'), icon: 'link', disabled: !connection.title, title: connection.title ?? t('worldBar.connectHint'), expands: asks, buttonRef: connectButton, run: asks ? toggle('connect') : connection.run }] : []),
    // A phone hides the words: the count stands beside the icon there.
    { id: 'menu', label: chosen ? t('selectedCount', { count: selected.length }) : t('worldBar.toolsMenu'), badge: chosen ? <span aria-hidden className={look.count}>{selected.length}</span> : undefined, icon: 'tools', shown: true, expands: true, buttonRef: menuButton, run: toggle('menu'), data: { 'data-testid': 'world-tools-button' } },
    ...(openAgents ? [{ id: 'agents', label: t('agents'), icon: 'users', run: () => openAgents() }] : []),
    ...(hasViews ? [{ id: 'views', label: tw('views'), icon: 'layer-guides', expands: true, buttonRef: viewsButton, run: toggle('views') }] : []),
    ...(canEdit ? sessionItems(['undo', 'redo']) : []),
    ...(folds ? [{ id: 'tools', label: t('worldBar.tools'), icon: 'menu', pressed: toolsOut, run: () => setToolsOut((out) => !out), data: { 'data-testid': 'world-tools' } }] : []),
  ];
  return <>
    <div ref={row} className={`${look.look} ${hosted ? look.hosted : `${look.web} ${styles.bar}`}`} data-tools={folds ? (toolsOut ? 'open' : 'folded') : undefined} data-testid="world-object-bar" data-tour="creation-object-palette">
      {/* ONE row, so one Tab stop and the arrow keys reach every icon in it. */}
      <IconBar label={t('worldBar.label')} mode="actions" value={open} items={phoneViewport ? [...items].sort((a, b) => PHONE_ORDER.indexOf(a.id) - PHONE_ORDER.indexOf(b.id)) : items} />
      <WorldToolsMenu open={open === 'menu'} ground={ground} anchorRef={menuButton} onClose={() => setOpen(null)} />
      <WorldConnectMenu open={open === 'connect'} connection={connection} anchorRef={connectButton} onClose={() => setOpen(null)} />
      <WorldViewsPopover open={open === 'views'} anchorRef={viewsButton} onClose={() => setOpen(null)} />
      <WorldBoardMenu anchorRef={menuButton} />
    </div>
    <WorldStopBar barDrawn />
  </>;
}
