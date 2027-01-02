/*
 * No `'use client'`: loaded only by the World page's client island.
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { IconBar, type IconBarItem } from '@builderforce/design-system/react';
import { sessionTone } from '@builderforce/creation-canvas-contract';
import type { WorldAgentsRequest } from '@builderforce/knowledge-graph-view';
import { useNewCanvas } from '@/components/navigation/useNewCanvas';
import { AnchoredPopover } from '@/components/ui/AnchoredPopover';
import { useMenuFocus } from '@/components/ui/useMenuFocus';
import { askForSessionTool, askForWorldSearch, forgetSessionTool, type SessionTool } from '@/lib/canvas/worldAsked';
import { useWorldSessions } from '@/lib/canvas/WorldSessionsContext';
import { usePhoneViewport } from '@/lib/usePhoneViewport';
import { BuildRow } from '../worldBuild/BuildRow';
import { useWholeWorldBuild } from '../worldBuild/useWholeWorldBuild';
import { toolsMenuItem } from './worldBarItems';
import { WorldBarRow } from './WorldBarRow';
import { useOfferWorldViews, WorldViewsPopover } from './worldViewsSlot';
import menus from './worldToolsMenu.module.css';
import styles from './wholeWorld.module.css';

interface MenuProps { open: boolean; anchorRef: RefObject<HTMLButtonElement | null>; onClose: () => void }

/** "Which session?": an object and a connection stand in a session, so the tool is taken in hand in the one that is chosen, or in a new one. */
function WhichSession({ tool, anchorRef, onClose }: Omit<MenuProps, 'open'> & { tool: SessionTool | null }) {
  const t = useTranslations('creationCanvas.wholeWorld');
  const layer = useRef<HTMLDivElement | null>(null);
  const sessions = useWorldSessions(null);
  const { newCanvas } = useNewCanvas();
  useMenuFocus(tool !== null, layer, anchorRef, '[data-iconbar-item]', onClose);
  const question = tool === 'connect' ? t('whichConnect') : t('whichAdd');
  const start = async (kind: SessionTool) => {
    askForSessionTool(kind, null);
    if (!await newCanvas()) forgetSessionTool();
  };
  return <AnchoredPopover open={tool !== null} anchorRef={anchorRef} layerRef={layer} onDismiss={onClose} placement="above" align="start"
    role="dialog" aria-label={question} className={`${menus.menu} ${menus.connect} ${styles.which}`} data-testid="world-which-session">
    <p className={menus.heading}>{question}</p>
    {tool && <IconBar label={question} mode="actions" orientation="vertical" value={null} onPick={onClose} items={[
      ...(sessions?.list ?? []).filter(({ canEdit }) => canEdit).map(({ id, title, stand }): IconBarItem => ({
        id, label: title, shown: true, run: () => { sessions?.enter(id); askForSessionTool(tool, id); },
        icon: <i className={styles.tone} style={{ background: stand.on === 'ground' ? sessionTone(stand.area.hue) : 'var(--bf-border)' }} />,
      })),
      { id: 'new-session', label: t('newSession'), icon: 'plus', shown: true, run: () => void start(tool) },
    ]} />}
  </AnchoredPopover>;
}

/** Everything else by name, as in a session. What works on one session's objects is listed too, and says that it needs one. */
function WholeWorldTools({ open, anchorRef, onClose }: MenuProps) {
  const t = useTranslations('creationCanvas');
  const tw = useTranslations('agentWorldShell');
  const layer = useRef<HTMLDivElement | null>(null);
  const { newCanvas } = useNewCanvas();
  useMenuFocus(open, layer, anchorRef, '[data-iconbar-item]', onClose);
  const inSession = (id: string, label: string, icon: string): IconBarItem => ({ id, label, icon, shown: true, disabled: true, title: t('wholeWorld.needsSession'), group: t('wholeWorld.inSession') });
  return <AnchoredPopover open={open} anchorRef={anchorRef} layerRef={layer} onDismiss={onClose} placement="above" align="end"
    role="dialog" aria-label={t('worldBar.toolsMenu')} className={`${menus.menu} ${menus.tools}`} data-testid="world-tools-menu">
    <IconBar label={t('worldBar.toolsMenu')} mode="actions" orientation="vertical" value={null} onPick={onClose} items={[
      { id: 'search', label: tw('search'), icon: 'search', shown: true, group: t('worldBar.groupWorld'), run: () => void askForWorldSearch() },
      { id: 'new', label: t('wholeWorld.newSession'), icon: 'plus', shown: true, group: t('worldBar.groupWorld'), run: () => void newCanvas() },
      inSession('select', t('worldBar.select'), 'marquee-select'),
      inSession('draw', t('worldBar.draw'), 'draw'),
      inSession('history', t('history'), 'clock'),
      inSession('app', t('surface.app.label'), 'app-surface'),
    ]} />
  </AnchoredPopover>;
}

/**
 * THE BAR OVER THE WHOLE WORLD: the same row as in a session (`WorldBarRow`), with the same buttons. What acts on the World does so
 * here; what acts on a session's objects asks which session. `openTab` opens a tab of the World's own panel: its Agents when none is named.
 * `hosted`: the host draws the World and places this bar in it (`WorldGround.bar`), and knows itself whether somebody is signed in.
 */
export function WholeWorldBar({ openTab, hosted }: { openTab: (tab?: WorldAgentsRequest['tab']) => void; hosted?: { signedIn: boolean } }) {
  const t = useTranslations('creationCanvas');
  const tw = useTranslations('agentWorldShell');
  const row = useRef<HTMLDivElement>(null);
  const add = useRef<HTMLButtonElement>(null), connect = useRef<HTMLButtonElement>(null), menu = useRef<HTMLButtonElement>(null), views = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState<SessionTool | 'menu' | 'views' | null>(null);
  const { build, steps } = useWholeWorldBuild(hosted?.signedIn);
  const hasViews = useOfferWorldViews(true, () => setOpen('views'));
  const phone = usePhoneViewport();
  // A host has the bar in the stage itself; the page has it over the World.
  const stageOf = useCallback(() => row.current?.closest('[data-canvas-shell], .aw-shell')?.querySelector('.aw-stage') ?? null, []);
  const backTo = useCallback(() => row.current?.querySelector<HTMLElement>("[data-iconbar-item='build']") ?? null, []);
  // Back out here, a tool that no session took is not wanted any more.
  useEffect(forgetSessionTool, []);
  const close = () => setOpen(null);
  const toggle = (which: NonNullable<typeof open>) => () => setOpen((now) => (now === which ? null : which));
  const items: IconBarItem[] = [
    { id: 'build', icon: 'move', ...build, data: { 'data-testid': 'world-build' } },
    { id: 'add', label: t('worldBar.add'), icon: 'add-object', shown: true, expands: true, buttonRef: add, run: toggle('add'), data: { 'data-testid': 'canvas-quick-add' } },
    { id: 'systems', label: t('worldBar.systems'), icon: 'workflow', run: () => openTab('systems') },
    { id: 'map', label: t('worldBar.map'), icon: 'minimap', run: () => openTab('map') },
    { id: 'connect', label: t('outlineAct.connect'), icon: 'link', expands: true, buttonRef: connect, run: toggle('connect') },
    toolsMenuItem({ t, count: 0, buttonRef: menu, run: toggle('menu') }),
    { id: 'agents', label: t('agents'), icon: 'users', run: () => openTab() },
    ...(hasViews ? [{ id: 'views', label: tw('views'), icon: 'layer-guides', expands: true, buttonRef: views, run: toggle('views') }] : []),
    ...steps,
  ];
  const tool = open === 'add' || open === 'connect' ? open : null;
  return <WorldBarRow rowRef={row} items={items} value={open} folds={phone && !hosted} hosted={hosted !== undefined}>
    <WhichSession tool={tool} anchorRef={open === 'connect' ? connect : add} onClose={close} />
    <WholeWorldTools open={open === 'menu'} anchorRef={menu} onClose={close} />
    <WorldViewsPopover open={open === 'views'} anchorRef={views} onClose={close} />
    <BuildRow session={null} stageOf={stageOf} backTo={backTo} />
  </WorldBarRow>;
}
