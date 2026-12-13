/*
 * The canvas icon set, as COMPONENTS.
 *
 * Every canvas surface — the desktop command rail, the phone action rail, the session bar — draws from the design
 * system's icon registry (`GLYPH_ICONS`: one 16×16 grid, one stroke weight). This table only names which entry each
 * command component is, so a command table that takes a `ComponentType` and every importer of `CanvasCommands` keep
 * working. A new command adds its drawing to the registry and one line here (or uses `<Icon name>` directly).
 */
import { iconComponent } from '@builderforce/design-system/react';

export const MinimapIcon = iconComponent('minimap');
export const CleanLayoutIcon = iconComponent('clean-layout');
export const ThreeDIcon = iconComponent('three-d');
export const ChatSurfaceIcon = iconComponent('chat-surface');
export const GraphSurfaceIcon = iconComponent('graph-surface');
export const AppSurfaceIcon = iconComponent('app-surface');
export const DepthIcon = iconComponent('depth');
export const MarqueeSelectIcon = iconComponent('marquee-select');
export const LayerGuidesIcon = iconComponent('layer-guides');
export const DropToLayersIcon = iconComponent('drop-to-layers');
export const ZoomInIcon = iconComponent('zoom-in');
export const ZoomOutIcon = iconComponent('zoom-out');
export const ResetViewIcon = iconComponent('reset-view');
export const FitViewIcon = iconComponent('fit-view');
export const FullscreenIcon = iconComponent('fullscreen');
export const ExitFullscreenIcon = iconComponent('exit-fullscreen');
export const CanvasFilesIcon = iconComponent('canvas-files');
export const CanvasDriveIcon = iconComponent('canvas-drive');
export const CanvasMiroIcon = iconComponent('canvas-miro');
export const CanvasSocialIcon = iconComponent('canvas-social');
export const CanvasAdsIcon = iconComponent('canvas-ads');

export const UndoIcon = iconComponent('undo');
export const RedoIcon = iconComponent('redo');
export const WalkthroughIcon = iconComponent('walkthrough');
export const OutcomeMetricsIcon = iconComponent('outcome-metrics');
export const DiagnosticsIcon = iconComponent('diagnostics');
export const StartCallIcon = iconComponent('start-call');
export const StandupIcon = iconComponent('standup');
export const RecordTalktrackIcon = iconComponent('record-talktrack');
export const MoreActionsIcon = iconComponent('more-horizontal');
export const ShareCanvasIcon = iconComponent('share-canvas');
export const ProveIdeaIcon = iconComponent('prove-idea');
export const DrawIcon = iconComponent('draw');
export const PresentIcon = iconComponent('present');
export const PublishCanvasIcon = iconComponent('publish-canvas');
export const RunCanvasIcon = iconComponent('run');
export const CollapseBarIcon = iconComponent('collapse-bar');
export const ExpandBarIcon = iconComponent('expand-bar');
export const DisclosureIcon = iconComponent('chevron-down');
export const AddObjectIcon = iconComponent('add-object');
export const ClosePaletteIcon = iconComponent('chevron-left');

export const PreviewReadingIcon = iconComponent('preview-reading');
export const CodeReadingIcon = iconComponent('code');
export const ConsoleReadingIcon = iconComponent('console-reading');
export const ViewportDesktopIcon = iconComponent('viewport-desktop');
export const ViewportTabletIcon = iconComponent('viewport-tablet');
export const ViewportMobileIcon = iconComponent('viewport-mobile');
export const AccessibleOutlineIcon = iconComponent('accessible-outline');
