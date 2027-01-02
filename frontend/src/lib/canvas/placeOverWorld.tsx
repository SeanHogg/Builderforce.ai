// No 'use client' directive: rendered only by the app shell, inside its client boundary.
/**
 * The page that is open over the World, handed from the shell, which holds the page, to the World's stage, which draws the panel it
 * stands in. The view is published apart from the page's own tree, so a page that renders does not render the boards.
 */
import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import type { WorldPlaceView } from '@builderforce/knowledge-graph-view';

type Publish = (view: WorldPlaceView | undefined) => void;

const OverContext = createContext(false);
const ViewContext = createContext<WorldPlaceView | undefined>(undefined);
const PublishContext = createContext<Publish>(() => undefined);

/** `over`: this address is a page's, open over the World. */
export function PlaceOverWorldProvider({ over, children }: { over: boolean; children: ReactNode }) {
  const [view, publish] = useState<WorldPlaceView>();
  return (
    <OverContext.Provider value={over}>
      <PublishContext.Provider value={publish}><ViewContext.Provider value={view}>{children}</ViewContext.Provider></PublishContext.Provider>
    </OverContext.Provider>
  );
}

/** Whether the address is a page's and not the World's own: its query then says nothing to the World. */
export const usePlaceIsOver = (): boolean => useContext(OverContext);

/**
 * What the address's query says to a World. `behind`: this World is the one pages open over, so while one is, it goes on with the
 * last query of its own.
 */
export function useWorldQuery(behind: boolean): string {
  const query = useSearchParams()?.toString() ?? '';
  const ofPage = usePlaceIsOver() && behind;
  const [own, setOwn] = useState(ofPage ? '' : query);
  if (!ofPage && own !== query) setOwn(query);
  return ofPage ? own : query;
}

/** For the stage the World is drawn on. */
export const useOpenPlaceView = (): WorldPlaceView | undefined => useContext(ViewContext);

/** Publishes the open page's view for as long as the caller is mounted. */
export function usePublishPlaceView(view: WorldPlaceView): void {
  const publish = useContext(PublishContext);
  useLayoutEffect(() => { publish(view); });
  useLayoutEffect(() => () => publish(undefined), [publish]);
}
