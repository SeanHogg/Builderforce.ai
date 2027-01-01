import type { ReactNode } from 'react';
import { HeaderBrain } from '@builderforce/knowledge-graph-view';
import { useAgentWorldCopy } from '@/lib/knowledge/useAgentWorldCopy';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { CanvasSurfaceProvider } from '../canvasSurfaceContext';
import { CanvasTopChrome, type CanvasTopChromeProps } from '../chrome/CanvasTopChrome';
import { WorldHeaderToolsProvider } from '../chrome/worldHeaderTools';

/** A chat that is shut, with nothing to say. */
function QuietBrain() {
  return <HeaderBrain copy={useAgentWorldCopy()} brain={{ shown: false, toggle: () => undefined }} />;
}

/** TEST-ONLY: the page's header on its own, with the session's parts stood in for and no copy of its own. A test says only what it is about. */
export function TestTopChrome({ surface = 'room', children, ...props }: Partial<CanvasTopChromeProps> & { surface?: CanvasSurfaceId; children?: ReactNode }) {
  return <WorldHeaderToolsProvider>
    <CanvasSurfaceProvider value={surface}>
      <CanvasTopChrome
        topChromeRef={() => undefined}
        title=""
        setSurface={() => undefined}
        collapsed={false}
        sessionId="s1"
        notice=""
        session={<><span data-header-part="saved" /><button type="button" data-header-part="people" /></>}
        share={<button type="button" data-header-part="share" />}
        brain={<QuietBrain />}
        {...props}
      />
    </CanvasSurfaceProvider>
    {children}
  </WorldHeaderToolsProvider>;
}
