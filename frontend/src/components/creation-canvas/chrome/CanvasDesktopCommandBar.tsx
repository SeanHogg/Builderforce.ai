import { canvasChromeShows } from '@/lib/canvasChrome';
import { CanvasCommandBar } from '../CanvasCommandBar';
import { useCanvasSurfaceSlice } from '../canvasBoardSlices';
import { useCanvasHandlers } from './useCanvasSessionActionHandlers';
import { CanvasBoardExtras } from './CanvasBoardExtras';
import { CanvasBoardMenu } from './CanvasBoardMenu';

/** The commands of a surface drawn on its own, on a desktop: the World's own stand in the World. */
export function CanvasDesktopCommandBar() {
  const { surface, barCollapsed: collapsed, setBarCollapsed: setCollapsed } = useCanvasSurfaceSlice();
  const handlers = useCanvasHandlers();
  return <CanvasCommandBar
    surface={surface}
    collapsed={collapsed}
    onToggleCollapse={() => setCollapsed(!collapsed)}
    handlers={handlers}
    boardMenu={<CanvasBoardMenu />}
    extras={canvasChromeShows('actions', collapsed) ? <CanvasBoardExtras /> : undefined}
  />;
}
