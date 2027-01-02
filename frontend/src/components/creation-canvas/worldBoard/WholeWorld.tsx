/*
 * No `'use client'`: loaded only by the World page's client island.
 */
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { nextAsk, type WorldAgentsRequest } from '@builderforce/knowledge-graph-view';
import { useOptionalBrainContext } from '@/lib/brain';
import { markWorldBrainPlace } from '@/lib/brain/worldBrainPlace';
import { WorldSessionsProvider } from '@/lib/canvas/WorldSessionsContext';
import { CanvasWorldSurface } from '../CanvasWorldSurface';
import { WorldHeaderToolsProvider } from '../chrome/worldHeaderTools';
import { useChromeSpace } from '../useChromeSpace';
import { LibraryInWorldProvider } from './LibraryInWorldProvider';
import { useAnsweredPlaces } from './useAnsweredPlaces';
import { useLibraryAsked } from './useLibraryAsked';
import { WholeWorldBar } from './WholeWorldBar';
import { WholeWorldHeader } from './WholeWorldHeader';
import { WholeWorldPrompt } from './WholeWorldPrompt';
import { WorldAreasProvider } from './worldAreas';
import { useWorldViewsPlace, WorldViewsSlotProvider } from './worldViewsSlot';
import styles from './wholeWorld.module.css';

const NO_BOARDS: readonly string[] = [];

interface WholeWorldProps { projectId: number | null; library: ReactNode }

/** The World and what stands over its ground: the bar, the prompt and the open chat, each in the room the others leave (`data-canvas-shell`, as on a board). */
function Ground({ projectId, library }: WholeWorldProps) {
  const box = useRef<HTMLDivElement>(null);
  const promptRef = useChromeSpace(box, '--composer-space');
  const viewsPlace = useWorldViewsPlace();
  // The same places a board's World has, so the same World stands here.
  const places = useAnsweredPlaces();
  const [asked, setAsked] = useState<WorldAgentsRequest>();
  const openTab = useCallback((tab?: WorldAgentsRequest['tab']) => setAsked({ tab, nonce: nextAsk() }), []);
  useLibraryAsked(useCallback(() => openTab('sessions'), [openTab]));
  const brainOpen = useOptionalBrainContext()?.open ?? false;
  return <div ref={box} className={styles.world} data-whole-world="" data-canvas-shell="" data-brain={brainOpen ? 'open' : undefined}>
    <div className={styles.ground}>
      <CanvasWorldSurface projectId={projectId} library={<LibraryInWorldProvider>{library}</LibraryInWorldProvider>}
        {...places} {...(asked && { agentsRequest: asked })} {...(viewsPlace && { viewsPlace })} />
    </div>
    <WholeWorldBar openTab={openTab} />
    <WholeWorldPrompt hostRef={promptRef} />
    <div ref={markWorldBrainPlace} className={styles.place} data-testid="whole-world-brain" />
  </div>;
}

/** The same World a board is drawn in, with no session entered: all the areas, and the page's `library` as All sessions. */
export function WholeWorld(props: WholeWorldProps) {
  return <WorldHeaderToolsProvider><WorldAreasProvider><WorldSessionsProvider here={NO_BOARDS} showing="world">
    <WholeWorldHeader />
    <WorldViewsSlotProvider><Ground {...props} /></WorldViewsSlotProvider>
  </WorldSessionsProvider></WorldAreasProvider></WorldHeaderToolsProvider>;
}
