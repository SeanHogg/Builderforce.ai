// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { IconBarItem } from '@builderforce/design-system/react';
import { useBoardOnScreen } from '@/lib/canvas/BoardOnScreenContext';
import { useSessionToolAsked, type SessionTool } from '@/lib/canvas/worldAsked';
import { useCanvasActionGroup, type CanvasActions } from '../canvasActionsContext';
import { useCanvasMenusSlice, useCanvasPanelsSlice, useCanvasTemplatesSlice, useCanvasViewSlice } from '../canvasBoardSlices';
import { useCanvasLensScope, useCanvasSync } from '../canvasRuntimeContext';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useSessionActionItems } from '../chrome/useSessionActionItems';
import { useLatestRef } from '../hooks/useLatestRef';
import { useBuildButton } from '../worldBuild/useBuildButton';
import { WorldBuildRow } from '../worldBuild/WorldBuildRow';
import { useConnectPress } from './useConnectTool';
import { useWorldBar } from './useWorldBar';
import { connectItem, offersUndo, toolsMenuItem } from './worldBarItems';
import { WorldBarRow } from './WorldBarRow';
import { WorldBoardMenu } from './WorldBoardMenu';
import { useSelectedConnection, WorldConnectMenu } from './WorldConnectMenu';
import { WorldStopBar } from './WorldStopBar';
import { WorldStreetMenu } from './WorldStreetMenu';
import { WorldToolsMenu } from './WorldToolsMenu';
import { useOfferWorldViews, WorldViewsPopover } from './worldViewsSlot';

/** The picker's width plus a margin: it opens over the bar, never off screen. */
const PICKER_CLEARANCE = 412;
const EDGE = 12;

/**
 * THE BAR OVER THE WORLD'S GROUND: Build (`useBuildButton`), put an object down, the Systems and the map (both open in the World's left panel), connect two
 * objects (the two selected, or the next two picked: `useConnectTool`), everything else by name (`WorldToolsMenu`, which a selection of
 * several names and heads), the session's agents, the World's views, undo and redo. Over an open surface it keeps all but what acts on
 * the ground. Where it has to be put away (`useWorldBar`) what is still running keeps a Stop (`WorldStopBar`).
 * On a phone it also holds the one icon that brings out the questions and the timeline (`WorldBarRow`).
 * `hosted`: the host draws the World and places this bar in it (`BoardWorld.session.tools`); there is nothing to fold there.
 */
export function WorldObjectBar({ hosted = false }: { hosted?: boolean }) {
  const t = useTranslations('creationCanvas');
  const tw = useTranslations('agentWorldShell');
  const row = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const viewsButton = useRef<HTMLButtonElement>(null);
  const { onStage, drawn, ground } = useWorldBar();
  const { cardsEditable } = useCanvasSync();
  const { canEdit, sessionId } = useCanvasSessionFacts();
  const { effectiveSelectedIds: selected } = useCanvasLensScope();
  const sessionItems = useSessionActionItems();
  const connection = useSelectedConnection();
  const asks = connection.ask !== null;
  const connectTool = useConnectPress();
  const { on: connecting, asked, press: pressConnect } = connectTool;
  const connectButton = useRef<HTMLButtonElement>(null);
  const build = useBuildButton(drawn, ground);
  const openAgents = (useCanvasActionGroup('brain') as CanvasActions['brain'] | undefined)?.openWorldAgent;
  const { closeMoreMenu } = useCanvasMenusSlice();
  const { setTemplateOpen } = useCanvasTemplatesSlice();
  const { objectPickerOpen, setObjectPicker, setNodePanel } = useCanvasPanelsSlice();
  const { phoneViewport } = useCanvasViewSlice();
  const [open, setOpen] = useState<'menu' | 'views' | 'connect' | null>(null);
  const hasViews = useOfferWorldViews(drawn, () => setOpen('views'));
  const closeBoardMenu = useCallback(() => { closeMoreMenu(); setTemplateOpen(false); }, [closeMoreMenu, setTemplateOpen]);
  // A menu goes with its bar, and does not come back with it. The board's own hangs on the same button, and goes with it too.
  useEffect(() => { if (!drawn) { setOpen(null); closeBoardMenu(); } }, [closeBoardMenu, drawn]);
  // So does the question of which way out, once other objects are selected.
  useEffect(() => { if (!asks) setOpen((now) => (now === 'connect' ? null : now)); }, [asks]);
  // Connect has both its ends, and the first is a step that decides: the question opens by itself. With the bar gone the tool goes too.
  const ask = drawn && asked && asks;
  useEffect(() => { if (ask) setOpen('connect'); if (ask || (connecting && !drawn)) pressConnect(); }, [ask, connecting, drawn, pressConnect]);

  const add = () => {
    if (objectPickerOpen) { setObjectPicker(null); return; }
    const bar = row.current?.getBoundingClientRect();
    const x = (bar ? bar.left + bar.width / 2 : window.innerWidth / 2) - PICKER_CLEARANCE / 2;
    setNodePanel(null);
    // At the bar's top edge: with no room under it, the picker stands on it (`SearchPicker`).
    setObjectPicker({ anchor: { x: Math.min(Math.max(EDGE, x), Math.max(EDGE, window.innerWidth - PICKER_CLEARANCE)), y: bar?.top ?? window.innerHeight } });
  };
  // Asked for over the whole World, which has no objects of its own: taken in hand here, once the ground can be worked on.
  const onScreen = useBoardOnScreen(), ready = onScreen && drawn && ground && cardsEditable;
  const tools = useLatestRef({ add, connect: () => { if (!connecting) pressConnect(); } });
  useSessionToolAsked(sessionId, useMemo(() => (ready ? (tool: SessionTool) => tools.current[tool]() : null), [ready, tools]));

  if (!onStage) return null;
  if (!drawn) return <WorldStopBar barDrawn={false} />;

  const toggle = (which: 'menu' | 'views' | 'connect') => () => {
    // One menu at a time.
    closeBoardMenu();
    setOpen((now) => (now === which ? null : which));
  };
  const items: IconBarItem[] = [
    ...(build ? [build] : []),
    ...(ground && cardsEditable ? [{ id: 'add', label: t('worldBar.add'), icon: 'add-object', shown: true, pressed: objectPickerOpen, run: add, data: { 'data-testid': 'canvas-quick-add' } }] : []),
    ...(ground && openAgents ? [
      { id: 'systems', label: t('worldBar.systems'), icon: 'workflow', run: () => openAgents(undefined, { tab: 'systems' }) },
      { id: 'map', label: t('worldBar.map'), icon: 'minimap', run: () => openAgents(undefined, { tab: 'map' }) },
    ] : []),
    ...(ground && connection.offered ? [connectItem({ t, connection, tool: connectTool, buttonRef: connectButton, askWayOut: toggle('connect') })] : []),
    toolsMenuItem({ t, count: ground ? selected.length : 0, buttonRef: menuButton, run: toggle('menu') }),
    ...(openAgents ? [{ id: 'agents', label: t('agents'), icon: 'users', run: () => openAgents() }] : []),
    ...(hasViews ? [{ id: 'views', label: tw('views'), icon: 'layer-guides', expands: true, buttonRef: viewsButton, run: toggle('views') }] : []),
    ...(offersUndo(canEdit, build) ? sessionItems(['undo', 'redo']) : []),
  ];
  return <>
    <WorldBarRow rowRef={row} items={items} value={open} folds={phoneViewport && !hosted} hosted={hosted}>
      <WorldToolsMenu open={open === 'menu'} ground={ground} anchorRef={menuButton} onClose={() => setOpen(null)} />
      <WorldConnectMenu open={open === 'connect'} connection={connection} anchorRef={connectButton} onClose={() => setOpen(null)} />
      <WorldStreetMenu shown={ground && connection.offered} anchorRef={connectButton} />
      <WorldViewsPopover open={open === 'views'} anchorRef={viewsButton} onClose={() => setOpen(null)} />
      <WorldBoardMenu anchorRef={menuButton} />
      <WorldBuildRow barRef={row} />
    </WorldBarRow>
    <WorldStopBar barDrawn />
  </>;
}
