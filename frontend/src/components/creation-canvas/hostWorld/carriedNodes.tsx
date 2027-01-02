import { useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { ObjectViewModel } from '@builderforce/knowledge-graph-view';
import shellStyles from '../CreationCanvas.module.css';

/**
 * A node of the canvas shown in another tree: the other tree gets an empty place to stand, and the node is drawn into it from here,
 * so it keeps the canvas's contexts, its state and its colours.
 */
export interface CarriedNodes<Name extends string> {
  /** What the other tree draws. A name without a node has none. */
  places: Partial<Record<Name, ReactElement>>;
  /** Drawn here, inside the canvas. */
  portals: ReactNode;
}

const IN_PLACE = { display: 'contents' } as const;

/** `palette`: the class that gives a node its colours in the other tree; null ⇒ that tree already stands inside the canvas's element. */
export function useCarriedNodes<Name extends string>(nodes: Partial<Record<Name, ReactNode>>, palette: string | null = shellStyles.canvasPortal ?? null): CarriedNodes<Name> {
  const [slots, setSlots] = useState<Partial<Record<Name, HTMLElement | null>>>({});
  // One element for each name, for good: a new one would be another tree's child and start its content over.
  const [stands] = useState(() => new Map<Name, ReactElement>());
  const standOf = (name: Name): ReactElement => {
    let stand = stands.get(name);
    if (!stand) {
      const place = (slot: HTMLElement | null) => setSlots((now) => (now[name] === slot ? now : { ...now, [name]: slot }));
      stand = <div key={name} ref={place} className={palette ?? undefined} style={IN_PLACE} />;
      stands.set(name, stand);
    }
    return stand;
  };
  const names = (Object.keys(nodes) as Name[]).filter((name) => nodes[name] != null);
  const shown = names.join(' ');
  // By which names there are: what a node says changes in its portal, not in the other tree.
  const places = useMemo(() => Object.fromEntries(names.map((name) => [name, standOf(name)])) as Partial<Record<Name, ReactElement>>, [shown]);
  const portals = names.map((name) => {
    const slot = slots[name];
    return slot ? createPortal(nodes[name], slot, name) : null;
  });
  return { places, portals };
}

const VIEW_NODES = ['body', 'toolbar', 'status', 'foot', 'problems', 'terminal'] as const;
type ViewNode = (typeof VIEW_NODES)[number];

/** An object panel's model whose nodes are carried: the panel is the host's, what stands in it is the board's. */
export function useCarriedView(view: ObjectViewModel | undefined, palette?: string | null): { view: ObjectViewModel | undefined; portals: ReactNode } {
  const nodes = useMemo(() => Object.fromEntries(VIEW_NODES.flatMap((name) => (view?.[name] != null ? [[name, view[name]]] : []))) as Partial<Record<ViewNode, ReactNode>>, [view]);
  const { places, portals } = useCarriedNodes(nodes, palette);
  return { view: useMemo(() => view && { ...view, ...places }, [view, places]), portals };
}
