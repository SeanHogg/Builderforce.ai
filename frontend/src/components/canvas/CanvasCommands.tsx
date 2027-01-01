import { ControlButton, Controls, type Node } from '@xyflow/react';
import { useTranslations } from 'next-intl';
import { useCallback, type CSSProperties, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { CanvasMiniMapPanel } from './commands/CanvasMiniMapPanel';
import { CanvasRailToggle } from './commands/CanvasRailToggle';
import { Icon } from '@/components/ui/Icon';
import { ThreeDRailCommands } from './commands/ThreeDRailCommands';

/*
 * THE path every canvas imports its commands from. The pieces live in `./commands/`
 * — the rail toggle, the 3D commands, the mini map and the arrange layout — and are
 * re-exported here so no importer has to know how they are split. Icons are not
 * re-exported: draw one with `<Icon name>` from the design system.
 */
export { CanvasRailToggle } from './commands/CanvasRailToggle';
export { CANVAS_FIT_MIN_ZOOM, canvasLayoutOrientation, cleanCanvasLayout, type CanvasLayoutOrientation } from './commands/cleanCanvasLayout';
export { useCanvasCleanLayout } from './commands/useCanvasCleanLayout';

type CanvasCommandsProps = {
  minimapOpen: boolean;
  setMinimapOpen: Dispatch<SetStateAction<boolean>>;
  onCleanLayout: () => void;
  showInteractive?: boolean;
  minimapNodeColor?: string | ((node: Node) => string);
  minimapMaskColor?: string;
  minimapStyle?: CSSProperties;
  /**
   * Extra `<ControlButton>`s appended to the rail (e.g. the accessible outline).
   * Canvas-specific commands belong on the SAME rail as zoom/fit rather than
   * floating separately, so there is one place to look for a canvas control.
   */
  extraControls?: ReactNode;
  /**
   * Supplied by canvases that can render themselves in 3D. The control appears
   * only when a canvas can actually honour it, so the rail never offers a view
   * that does not exist — the component decides its own visibility rather than
   * every caller repeating the same condition.
   */
  onToggleThreeD?: () => void;
  threeDActive?: boolean;
};

/**
 * The common command rail and dismissible mini map used by every spatial canvas.
 *
 * The mini map is a map OF the flat board, so it — and the button that opens it —
 * stand down while a canvas is being read in 3D: the scene is the map at that
 * point, and a stale top-down thumbnail would describe a view nobody is looking
 * at. For the same reason the flat zoom, fit and lock commands hand over to the
 * scene's own depth, zoom and reset while 3D is on. This is the ONLY command bar
 * a canvas has in either view, so a mode never has to grow a toolbar of its own.
 */
export function CanvasCommands({
  minimapOpen,
  setMinimapOpen,
  onCleanLayout,
  showInteractive = true,
  minimapNodeColor,
  minimapMaskColor,
  minimapStyle,
  extraControls,
  onToggleThreeD,
  threeDActive = false,
}: CanvasCommandsProps) {
  const t = useTranslations('canvasCommands');
  const toggleMinimap = useCallback(() => setMinimapOpen((open) => !open), [setMinimapOpen]);
  return <>
    <Controls
      position="bottom-left"
      showZoom={!threeDActive}
      showFitView={!threeDActive}
      showInteractive={showInteractive && !threeDActive}
    >
      <ControlButton onClick={onCleanLayout} aria-label={t('cleanLayout')} title={t('cleanLayout')}>
        <Icon name="clean-layout" size={null} />
      </ControlButton>
      {onToggleThreeD && <CanvasRailToggle
        pressed={threeDActive}
        onClick={onToggleThreeD}
        label={t('threeD.toggle')}
        activeTitle={t('threeD.exit')}
        inactiveTitle={t('threeD.enter')}
      >
        <Icon name="three-d" size={null} />
      </CanvasRailToggle>}
      <ThreeDRailCommands threeDActive={threeDActive} />
      {!threeDActive && <CanvasRailToggle
        pressed={minimapOpen}
        onClick={toggleMinimap}
        label={t('toggleMiniMap')}
        activeTitle={t('hideMiniMap')}
        inactiveTitle={t('showMiniMap')}
      >
        <Icon name="minimap" size={null} />
      </CanvasRailToggle>}
      {extraControls}
    </Controls>
    <CanvasMiniMapPanel
      minimapOpen={minimapOpen}
      setMinimapOpen={setMinimapOpen}
      threeDActive={threeDActive}
      nodeColor={minimapNodeColor}
      maskColor={minimapMaskColor}
      style={minimapStyle}
    />
  </>;
}
