import { ControlButton } from '@xyflow/react';
import { useTranslations } from 'next-intl';
import { Icon, type IconName } from '@/components/ui/Icon';
import { useCanvas3DControls, type Canvas3DControls } from '../canvas3dControls';
import { CanvasRailToggle } from './CanvasRailToggle';

/**
 * The scene's own commands, in rail order. A command the scene does not publish
 * (`run` returns undefined) is simply not drawn — so a new 3D command is one row
 * here, not another branch in the rail.
 */
type ThreeDRailCommand =
  | {
    kind: 'toggle';
    id: string;
    /** `canvasCommands` catalog keys: the stable name, and the tooltip while on / off. */
    label: string;
    activeTitle: string;
    inactiveTitle: string;
    pressed: (controls: Canvas3DControls) => boolean;
    run: (controls: Canvas3DControls) => () => void;
    icon: IconName;
  }
  | {
    kind: 'button';
    id: string;
    label: string;
    run: (controls: Canvas3DControls) => (() => void) | undefined;
    icon: IconName;
  };

const THREE_D_RAIL_COMMANDS: readonly ThreeDRailCommand[] = [
  {
    kind: 'toggle',
    id: 'depth',
    label: 'threeD.depthGroup',
    activeTitle: 'threeD.depthGroupActive',
    inactiveTitle: 'threeD.depthGroupInactive',
    pressed: (c) => c.depthMode !== 'flow',
    run: (c) => c.toggleDepth,
    icon: 'depth',
  },
  {
    kind: 'toggle',
    id: 'layers',
    label: 'threeD.layerGuides',
    activeTitle: 'threeD.layerGuidesActive',
    inactiveTitle: 'threeD.layerGuidesInactive',
    pressed: (c) => c.layersVisible,
    run: (c) => c.toggleLayers,
    icon: 'layer-guides',
  },
  { kind: 'button', id: 'dropToLayers', label: 'threeD.dropToLayers', run: (c) => c.dropToLayers, icon: 'drop-to-layers' },
  { kind: 'button', id: 'zoomIn', label: 'threeD.zoomIn', run: (c) => c.zoomIn, icon: 'zoom-in' },
  { kind: 'button', id: 'zoomOut', label: 'threeD.zoomOut', run: (c) => c.zoomOut, icon: 'zoom-out' },
  { kind: 'button', id: 'reset', label: 'threeD.reset', run: (c) => c.resetView, icon: 'reset-view' },
];

/**
 * The scene's depth, layer, zoom and reset commands — the flat zoom, fit and lock
 * hand over to these while 3D is on. Nothing while the board is flat, or before the
 * scene has published its controls.
 */
export function ThreeDRailCommands({ threeDActive }: { threeDActive: boolean }) {
  const t = useTranslations('canvasCommands');
  // Published by the scene while it is on screen; null in the flat view.
  const threeD = useCanvas3DControls();
  if (!threeDActive || !threeD) return null;
  return <>
    {THREE_D_RAIL_COMMANDS.map((command) => {
      if (command.kind === 'toggle') {
        return <CanvasRailToggle
          key={command.id}
          pressed={command.pressed(threeD)}
          onClick={command.run(threeD)}
          label={t(command.label)}
          activeTitle={t(command.activeTitle)}
          inactiveTitle={t(command.inactiveTitle)}
        >
          <Icon name={command.icon} size={null} />
        </CanvasRailToggle>;
      }
      const run = command.run(threeD);
      return run ? <ControlButton key={command.id} onClick={run} aria-label={t(command.label)} title={t(command.label)}>
        <Icon name={command.icon} size={null} />
      </ControlButton> : null;
    })}
  </>;
}
