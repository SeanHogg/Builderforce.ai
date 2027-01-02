// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { creationObjectName } from './creationObjectRegistry';
import type { CreationFlowNode } from './CreationNode';
import { stepOutletsOf } from './worldBoard/worldObjects';
import styles from './styles/panels.module.css';

/** A choice's value: the outlet an arm leaves by (none for most objects) and the object it goes to. */
const choiceOf = (target: string, outlet = '') => JSON.stringify([outlet, target]);

export interface ConnectChoiceProps {
  node: CreationFlowNode;
  /** What it can be connected to. */
  targets: readonly CreationFlowNode[];
  onConnect: (source: string, target: string, outlet: string | null) => void;
}

/**
 * The Outline's way to connect an object: what to, and by which way out when it is a step that decides. Choosing connects nothing
 * yet: the arrow keys go through the list, and the button makes the connection. A run follows the arm whose name is the step's
 * answer, so an arm with no way out named would always run.
 */
export function ConnectChoice({ node, targets, onConnect }: ConnectChoiceProps) {
  const t = useTranslations('creationCanvas.outlineAct');
  const [chosen, setChosen] = useState('');
  const outlets = stepOutletsOf(node);
  const options = (outlet?: string) => targets.map((one) => <option key={one.id} value={choiceOf(one.id, outlet)}>{creationObjectName(one.data)}</option>);
  const connect = () => {
    if (!chosen) return;
    const [outlet, target] = JSON.parse(chosen) as [string, string];
    onConnect(node.id, target, outlet || null);
    setChosen('');
  };
  const name = t('connectTo', { title: creationObjectName(node.data) });
  return <div className={styles.outlineConnect}>
    <label>{t('connect')}
      <select className="input" value={chosen} aria-label={name} onChange={(event) => setChosen(event.target.value)}>
        <option value="">{t('choose')}</option>
        {outlets ? outlets.map((outlet) => <optgroup key={outlet.id} label={outlet.name}>{options(outlet.id)}</optgroup>) : options()}
      </select>
    </label>
    <button type="button" disabled={!chosen} onClick={connect}>{t('connect')}</button>
  </div>;
}
