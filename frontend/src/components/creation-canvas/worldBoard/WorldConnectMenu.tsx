// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useMemo, useRef, type RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { IconBar } from '@builderforce/design-system/react';
import { AnchoredPopover } from '@/components/ui/AnchoredPopover';
import { useMenuFocus } from '@/components/ui/useMenuFocus';
import { useCanvasDrawingSlice, useCanvasGraph } from '../canvasBoardSlices';
import { useCanvasLensScope } from '../canvasRuntimeContext';
import { creationObjectName } from '../creationObjectRegistry';
import { streetBetween, streetOf } from './streets';
import { useObjectConnection } from './useObjectConnection';
import { stepOutletsOf } from './worldObjects';
import styles from './worldToolsMenu.module.css';

export interface SelectedConnection {
  offered: boolean;
  /** What pressing Connect does, in words: from which object to which. Undefined unless exactly two are selected that can be connected. */
  title: string | undefined;
  /** Connects the two and opens the details of their connection; only opens them when they are connected already. Undefined unless exactly two are selected, and when the first has to be asked which way out (`ask`). */
  run: (() => void) | undefined;
  /** The first object is a step that decides: which of its ways out the connection leaves by is asked (`WorldConnectMenu`). */
  ask: { outlets: readonly { id: string; name: string; run: () => void }[] } | null;
  /** The one object that is selected, when a connection can start from it. */
  from: string | undefined;
  /** Two are selected, and somebody else holds one of them. */
  held: boolean;
}

/** Connecting the two selected objects, from the one selected first to the other. */
export function useSelectedConnection(): SelectedConnection {
  const t = useTranslations('creationCanvas');
  const { effectiveSelectedIds: [source, target, more] } = useCanvasLensScope();
  const { nodes, edges } = useCanvasGraph();
  const { setStreet } = useCanvasDrawingSlice();
  const { offered, held, can, connect } = useObjectConnection();
  return useMemo(() => {
    const two = source && target && !more;
    if (!two || !can(source, target)) {
      return { offered, title: undefined, run: undefined, ask: null, from: source && !target && !held(source) ? source : undefined, held: Boolean(two && (held(source) || held(target))) };
    }
    const from = nodes.find((node) => node.id === source), to = nodes.find((node) => node.id === target);
    const title = t('worldBar.connectPair', { from: from ? creationObjectName(from.data) : source, to: to ? creationObjectName(to.data) : target });
    const outlets = from && to ? stepOutletsOf(from) : null;
    const details = () => setStreet({ one: source, other: target });
    const ask = outlets ? { outlets: outlets.map(({ id, name }) => ({ id, name, run: () => { connect(source, target, id); details(); } })) } : null;
    const joined = ask ? undefined : streetBetween(edges, source, target);
    if (joined) {
      const { from: start, to: end } = streetOf(joined, nodes);
      return { offered, title: t('worldBar.connected', { from: start, to: end }), run: details, ask, from: undefined, held: false };
    }
    return { offered, title, run: ask ? undefined : () => { connect(source, target); details(); }, ask, from: undefined, held: false };
  }, [can, connect, edges, held, more, nodes, offered, setStreet, source, t, target]);
}

/** Which way out of a deciding step the connection leaves by: one button each, so the arrow keys only go through them. */
export function WorldConnectMenu({ open, connection: { ask, title }, anchorRef, onClose }: { open: boolean; connection: SelectedConnection; anchorRef: RefObject<HTMLButtonElement | null>; onClose: () => void }) {
  const layer = useRef<HTMLDivElement | null>(null);
  useMenuFocus(open && ask !== null, layer, anchorRef, '[data-iconbar-item]', onClose);
  if (!ask || !title) return null;
  return <AnchoredPopover open={open} anchorRef={anchorRef} layerRef={layer} onDismiss={onClose} placement="above" align="end"
    role="dialog" aria-label={title} className={`${styles.menu} ${styles.connect}`} data-testid="world-connect-menu">
    <span className={styles.heading}>{title}</span>
    <IconBar label={title} mode="actions" orientation="vertical" value={null} onPick={onClose} items={ask.outlets.map(({ id, name, run }) => ({ id, label: name, shown: true, run }))} />
  </AnchoredPopover>;
}
