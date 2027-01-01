// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { canvasPlacementUnlocked } from './creationCanvasLayout';
import { creationObjectName } from './creationObjectRegistry';
import type { CreationFlowNode } from './CreationNode';
import { stepOutletsOf } from './worldBoard/worldObjects';
import styles from './styles/panels.module.css';

/** A choice's value: the outlet an arm leaves by (none for most objects) and the object it goes to. */
const choiceOf = (target: string, outlet = '') => JSON.stringify([outlet, target]);

export interface CanvasOutlineActionsProps {
  node: CreationFlowNode;
  /** Every object of the board: what can be connected to, and the frames among them. */
  nodes: readonly CreationFlowNode[];
  onConnect: (source: string, target: string, outlet: string | null) => void;
  onMoveIntoFrame: (id: string, frameId: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
}

/**
 * What can be done to one object without pointing at it: connect it, put it in a frame, duplicate it, delete it. This is the whole
 * of the board's editing for a person with no 3D view, a phone, or a screen reader. The choices are drawn only once opened, so a
 * board of hundreds of objects does not list every object under every other one.
 */
export function CanvasOutlineActions({ node, nodes, onConnect, onMoveIntoFrame, onDuplicate, onDelete }: CanvasOutlineActionsProps) {
  const t = useTranslations('creationCanvas.outlineAct');
  const [open, setOpen] = useState(false);
  const body = useId();
  const title = creationObjectName(node.data);
  return <div className={styles.outlineActions}>
    <button type="button" aria-expanded={open} aria-controls={open ? body : undefined} aria-label={t('menu', { title })} title={t('menu', { title })} onClick={() => setOpen((was) => !was)}>⋯</button>
    {open && <OpenActions id={body} title={title} node={node} nodes={nodes} onConnect={onConnect} onMoveIntoFrame={onMoveIntoFrame} onDuplicate={onDuplicate} onDelete={onDelete} />}
  </div>;
}

function OpenActions({ id, title, node, nodes, onConnect, onMoveIntoFrame, onDuplicate, onDelete }: CanvasOutlineActionsProps & { id: string; title: string }) {
  const t = useTranslations('creationCanvas.outlineAct');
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
    {others.length > 0 && <label>{t('connect')}
      <select className="input" value="" aria-label={t('connectTo', { title })} onChange={(event) => connect(event.target.value)}>
        <option value="">{t('choose')}</option>
        {outlets ? outlets.map((outlet) => <optgroup key={outlet.id} label={outlet.name}>{targets(outlet.id)}</optgroup>) : targets()}
      </select>
    </label>}
    {unlocked && frames.length > 0 && <label>{t('intoFrame')}
      <select className="input" value="" aria-label={t('intoFrameOf', { title })} onChange={(event) => { if (event.target.value) onMoveIntoFrame(node.id, event.target.value); }}>
        <option value="">{t('choose')}</option>
        {frames.map((frame) => <option key={frame.id} value={frame.id}>{creationObjectName(frame.data)}</option>)}
      </select>
    </label>}
    <button type="button" onClick={() => onDuplicate(node.id)}>{t('duplicate')}</button>
    {unlocked && <button type="button" data-danger="" onClick={() => onDelete(node.id)}>{t('delete')}</button>}
  </div>;
}
