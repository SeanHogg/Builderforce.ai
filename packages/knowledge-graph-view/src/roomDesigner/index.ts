/**
 * `@builderforce/knowledge-graph-view/room-designer` — the ONE Room design tab, for the web canvas and the VS Code World. A narrow
 * entry on purpose: a host's design tab needs the rail, not the whole World stage.
 */

export { roomDesignFromUpload, roomFileName } from './roomDesignFile';
export { RoomDesignerRail, type RoomDesignerRailProps } from './RoomDesignerRail';
export { RoomDesignTab, type RoomDesignTabProps, type WorldRoomPorts } from './RoomDesignTab';
export { RoomPieceInspector } from './RoomPieceInspector';
export { useFurnitureDesigner, type FurnitureDesigner } from './useFurnitureDesigner';
export { ROOM_DESIGNER_LABELS_EN, roomDesignerLabelsFrom } from './roomDesignerLabels';
export { ROOM_STRUCTURE_LABELS_EN } from './roomStructureLabels';
export { refusalText, roomPieceNames, UploadNeedsAccount } from './roomWords';
export type { ArrangeAnswer, ArrangePlan, ArrangeStep, LeftOut, WorldArranger } from '../stage/world/worldFile/arrangement';
export { useRoomView, type RoomLevelChoice, type RoomView } from './roomView';
export type {
    RoomBindingChoice, RoomBindingLists, RoomDesignerLabels, RoomDesignerPorts, RoomDesignerRoom, RoomDesignerRooms, RoomOpened, RoomPieceSelection,
    RoomSurroundings, RoomUnavailable,
} from './roomDesignerTypes';
