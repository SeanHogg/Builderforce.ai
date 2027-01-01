// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useMemo, useRef, type RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { AnchoredPopover } from '@/components/ui/AnchoredPopover';
import { useMenuFocus } from '@/components/ui/useMenuFocus';
import { useCanvasGraph } from '../canvasBoardSlices';
import { useCanvasLensScope } from '../canvasRuntimeContext';
import { ConnectChoice } from '../ConnectChoice';
import { creationObjectName } from '../creationObjectRegistry';
import type { CreationFlowNode } from '../CreationNode';
import { useObjectConnection } from './useObjectConnection';
import { stepOutletsOf } from './worldObjects';
import styles from './worldToolsMenu.module.css';

export interface SelectedConnection {
  offered: boolean;
  /** What pressing Connect does, in words: from which object to which. Undefined unless exactly two are selected. */
  title: string | undefined;
  /** Connects the two. Undefined unless exactly two are selected, and when the first has to be asked which way out (`ask`). */
  run: (() => void) | undefined;
  /** The first object is a step that decides: which way out the connection leaves by is asked (`WorldConnectMenu`). */
  ask: { from: CreationFlowNode; to: CreationFlowNode } | null;
}

/** Connecting the two selected objects, from the one selected first to the other. */
export function useSelectedConnection(): SelectedConnection {
  const t = useTranslations('creationCanvas');
  const { effectiveSelectedIds: [source, target, more] } = useCanvasLensScope();
  const { nodes } = useCanvasGraph();
  const { offered, can, connect } = useObjectConnection();
  return useMemo(() => {
    if (!source || !target || more || !can(source, target)) return { offered, title: undefined, run: undefined, ask: null };
    const from = nodes.find((node) => node.id === source), to = nodes.find((node) => node.id === target);
    const title = t('worldBar.connectPair', { from: from ? creationObjectName(from.data) : source, to: to ? creationObjectName(to.data) : target });
    const ask = from && to && stepOutletsOf(from) ? { from, to } : null;
    return { offered, title, run: ask ? undefined : () => connect(source, target), ask };
  }, [can, connect, more, nodes, offered, source, t, target]);
}

/** Which way out of a deciding step the connection leaves by. */
export function WorldConnectMenu({ open, connection: { ask, title }, anchorRef, onClose }: { open: boolean; connection: SelectedConnection; anchorRef: RefObject<HTMLButtonElement | null>; onClose: () => void }) {
  const layer = useRef<HTMLDivElement | null>(null);
  const { connect } = useObjectConnection();
  useMenuFocus(open && ask !== null, layer, anchorRef, 'select', onClose);
  if (!ask) return null;
  return <AnchoredPopover open={open} anchorRef={anchorRef} layerRef={layer} onDismiss={onClose} placement="above" align="end"
    role="dialog" aria-label={title} className={`${styles.menu} ${styles.connect}`} data-testid="world-connect-menu">
    <span className={styles.heading}>{title}</span>
    <ConnectChoice node={ask.from} targets={[ask.to]} onConnect={(source, target, outlet) => { connect(source, target, outlet); onClose(); }} />
  </AnchoredPopover>;
}
