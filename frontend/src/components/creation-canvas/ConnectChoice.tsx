// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useTranslations } from 'next-intl';
import { creationObjectName } from './creationObjectRegistry';
import type { CreationFlowNode } from './CreationNode';
import { stepOutletsOf } from './worldBoard/worldObjects';

/** A choice's value: the outlet an arm leaves by (none for most objects) and the object it goes to. */
const choiceOf = (target: string, outlet = '') => JSON.stringify([outlet, target]);

export interface ConnectChoiceProps {
  node: CreationFlowNode;
  /** What it can be connected to. */
  targets: readonly CreationFlowNode[];
  onConnect: (source: string, target: string, outlet: string | null) => void;
}

/**
 * What an object is connected to, and by which way out when it is a step that decides: the one chooser of the Outline and of the
 * World's bar. A run follows the arm whose name is the step's answer, so an arm with no way out named would always run.
 */
export function ConnectChoice({ node, targets, onConnect }: ConnectChoiceProps) {
  const t = useTranslations('creationCanvas.outlineAct');
  const outlets = stepOutletsOf(node);
  const options = (outlet?: string) => targets.map((one) => <option key={one.id} value={choiceOf(one.id, outlet)}>{creationObjectName(one.data)}</option>);
  const connect = (value: string) => {
    if (!value) return;
    const [outlet, target] = JSON.parse(value) as [string, string];
    onConnect(node.id, target, outlet || null);
  };
  return <select className="input" value="" aria-label={t('connectTo', { title: creationObjectName(node.data) })} onChange={(event) => connect(event.target.value)}>
    <option value="">{t('choose')}</option>
    {outlets ? outlets.map((outlet) => <optgroup key={outlet.id} label={outlet.name}>{options(outlet.id)}</optgroup>) : options()}
  </select>;
}
