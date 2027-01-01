// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useId, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { IconBar } from '@builderforce/design-system/react';
import { ReadAloud } from '@/components/ReadAloud';
import { canvasProseText } from '@/lib/canvasProse';
import { canvasNodeDimensions, canvasPlacementUnlocked } from './creationCanvasLayout';
import { creationObjectName } from './creationObjectRegistry';
import type { CreationFlowNode } from './CreationNode';
import { PendingRemovalNotice } from './PendingRemovalNotice';
import { cardResizable, leastSizeOf, stepOutletsOf } from './worldBoard/worldObjects';
import styles from './styles/panels.module.css';

/** A choice's value: the outlet an arm leaves by (none for most objects) and the object it goes to. */
const choiceOf = (target: string, outlet = '') => JSON.stringify([outlet, target]);

export interface CanvasOutlineActionsProps {
  node: CreationFlowNode;
  /** Every object of the board: what can be connected to, and the frames among them. */
  nodes: readonly CreationFlowNode[];
  onConnect: (source: string, target: string, outlet: string | null) => void;
  onMoveIntoFrame: (id: string, frameId: string) => void;
  /** The size asked for, board px. */
  onResize: (node: CreationFlowNode, size: { width: number; height: number }) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  /** Locks the object in place, or unlocks it. */
  onToggleLock: (id: string) => void;
  /** Hides the object from the ground, or shows it again. A hidden object is still listed here. */
  onToggleHidden: (id: string) => void;
  /** Opens the object's settings. An object that opens as an editor (a website, a video) has no card to open them from. */
  onSettings?: (id: string) => void;
  /** Keeps an object an agent asked to remove. The question is asked here too, for an object with no card to ask it on. */
  onKeep?: (id: string) => void;
  /** The board's connections, and how one is removed: this list is where a connection is taken away. */
  connections?: readonly { id: string; source: string; target: string; label?: unknown }[];
  onDisconnect?: (connectionId: string) => void;
}

/**
 * What can be done to one object without pointing at it: connect and disconnect it, put it in a frame, resize it, lock it, hide it,
 * duplicate it, delete it. This is the whole of the board's editing for a person with no 3D view, a phone, or a screen reader. The choices are drawn only once
 * opened, so a board of hundreds of objects does not list every object under every other one.
 */
export function CanvasOutlineActions(props: CanvasOutlineActionsProps) {
  const t = useTranslations('creationCanvas.outlineAct');
  const [open, setOpen] = useState(false);
  const body = useId();
  const title = creationObjectName(props.node.data);
  return <div className={styles.outlineActions}>
    {props.onKeep && <PendingRemovalNotice id={props.node.id} data={props.node.data} onAccept={props.onDelete} onKeep={props.onKeep} />}
    <button type="button" aria-expanded={open} aria-controls={open ? body : undefined} aria-label={t('menu', { title })} title={t('menu', { title })} onClick={() => setOpen((was) => !was)}>⋯</button>
    {open && <OpenActions {...props} id={body} title={title} />}
  </div>;
}

const SIDES = ['width', 'height'] as const;

/** An object's width and height, typed and sent together. What is not being typed follows the board. */
function SizeForm({ node, title, onResize }: Pick<CanvasOutlineActionsProps, 'node' | 'onResize'> & { title: string }) {
  const t = useTranslations('creationCanvas.outlineAct');
  const [typed, setTyped] = useState<{ width?: string; height?: string }>({});
  const now = canvasNodeDimensions(node);
  const least = leastSizeOf(node);
  const shown = (side: (typeof SIDES)[number]) => typed[side] ?? String(Math.round(now[side]));
  const send = (event: FormEvent) => {
    event.preventDefault();
    onResize(node, { width: Number(shown('width')), height: Number(shown('height')) });
    setTyped({});
  };
  return <form className={styles.outlineSize} aria-label={t('sizeOf', { title })} onSubmit={send}>
    {SIDES.map((side) => <label key={side}>{t(side)}
      <input className="input" type="number" inputMode="numeric" required min={Math.ceil(least[side])} value={shown(side)} onChange={(event) => setTyped({ ...typed, [side]: event.target.value })} />
    </label>)}
    <button type="submit">{t('resize')}</button>
  </form>;
}

/** Lock and hide, as the World's own bar offers them. The one that is on shows its text, which is how it is turned off. */
function PlacementBar({ node, title, onToggleLock, onToggleHidden }: Pick<CanvasOutlineActionsProps, 'node' | 'onToggleLock' | 'onToggleHidden'> & { title: string }) {
  const t = useTranslations('creationCanvas');
  const locked = !canvasPlacementUnlocked(node);
  const hidden = node.data.placementHidden === true;
  const toggles: Record<string, (id: string) => void> = { lock: onToggleLock, hide: onToggleHidden };
  return <IconBar label={t('outlineAct.menu', { title })} mode="actions" value={null} onPick={(id) => toggles[id]?.(node.id)} items={[
    { id: 'lock', label: t(locked ? 'unlock' : 'lock'), icon: 'lock', shown: locked },
    { id: 'hide', label: t(hidden ? 'outlineAct.show' : 'hide'), icon: hidden ? 'eye-off' : 'eye', shown: hidden },
  ]} />;
}

function OpenActions({ id, title, node, nodes, connections = [], onConnect, onDisconnect, onMoveIntoFrame, onResize, onDuplicate, onDelete, onToggleLock, onToggleHidden, onSettings }: CanvasOutlineActionsProps & { id: string; title: string }) {
  const t = useTranslations('creationCanvas.outlineAct');
  const cardT = useTranslations('creationCanvas.node');
  const own = onDisconnect ? connections.filter((one) => one.source === node.id || one.target === node.id) : [];
  const nameOf = (one: string) => { const found = nodes.find((each) => each.id === one); return found ? creationObjectName(found.data) : one; };
  const others = nodes.filter((one) => one.id !== node.id);
  const frames = others.filter((one) => one.data.kind === 'frame');
  const outlets = stepOutletsOf(node);
  const unlocked = canvasPlacementUnlocked(node);
  const targets = (outlet?: string) => others.map((one) => <option key={one.id} value={choiceOf(one.id, outlet)}>{creationObjectName(one.data)}</option>);
  const connect = (value: string) => {
    if (!value) return;
    const [outlet, target] = JSON.parse(value) as [string, string];
    onConnect(node.id, target, outlet || null);
  };
  return <div id={id} className={styles.outlineActionsBody}>
    {onSettings && <button type="button" onClick={() => onSettings(node.id)}>{cardT('openSettings', { title })}</button>}
    {others.length > 0 && <label>{t('connect')}
      <select className="input" value="" aria-label={t('connectTo', { title })} onChange={(event) => connect(event.target.value)}>
        <option value="">{t('choose')}</option>
        {outlets ? outlets.map((outlet) => <optgroup key={outlet.id} label={outlet.name}>{targets(outlet.id)}</optgroup>) : targets()}
      </select>
    </label>}
    {own.length > 0 && <label>{t('disconnect')}
      <select className="input" value="" aria-label={t('disconnectOf', { title })} onChange={(event) => { if (event.target.value) onDisconnect?.(event.target.value); }}>
        <option value="">{t('chooseConnection')}</option>
        {own.map((one) => <option key={one.id} value={one.id}>{`${nameOf(one.source)} → ${nameOf(one.target)}${typeof one.label === 'string' && one.label ? `: ${one.label}` : ''}`}</option>)}
      </select>
    </label>}
    {unlocked && frames.length > 0 && <label>{t('intoFrame')}
      <select className="input" value="" aria-label={t('intoFrameOf', { title })} onChange={(event) => { if (event.target.value) onMoveIntoFrame(node.id, event.target.value); }}>
        <option value="">{t('choose')}</option>
        {frames.map((frame) => <option key={frame.id} value={frame.id}>{creationObjectName(frame.data)}</option>)}
      </select>
    </label>}
    {cardResizable(node) && <SizeForm node={node} title={title} onResize={onResize} />}
    {/* An object that opens as an editor (a document) has no card to be listened to from. */}
    <ReadAloud text={canvasProseText(node.data)} />
    <PlacementBar node={node} title={title} onToggleLock={onToggleLock} onToggleHidden={onToggleHidden} />
    <button type="button" onClick={() => onDuplicate(node.id)}>{t('duplicate')}</button>
    {unlocked && <button type="button" data-danger="" onClick={() => onDelete(node.id)}>{t('delete')}</button>}
  </div>;
}
