/**
 * The World's Room design tab, the same one on the web canvas and in the editor: the Room designer's rail in the colours of the theme
 * on show, with what stands around the office for an export of the whole World. A host supplies its words and its ports.
 */

import { useMemo } from 'react';
import type { ReadModelFile } from '@builderforce/stage3d';
import { useRoomPalette } from '@builderforce/stage3d/palette';
import { MODEL_FILES_OFFERED } from './modelFilesOffered';
import { RoomDesignerRail, type RoomDesignerRailProps } from './RoomDesignerRail';
import type { RoomDesignerPorts, RoomSurroundings } from './roomDesignerTypes';

/** The ports a World host supplies in full: without `readModel` a piece whose model is refused could not say why it is a box. */
export type WorldRoomPorts = Omit<RoomDesignerPorts, 'readModel'> & Required<Pick<RoomDesignerPorts, 'saveFile' | 'bindings'>> & {
    /** The reader the World's room has, so a model shown there is not read a second time. Undefined only where no room can be read. */
    readModel: ReadModelFile | undefined;
};

export interface RoomDesignTabProps extends Omit<RoomDesignerRailProps, 'palette' | 'ports' | 'modelFiles'> {
    theme: 'light' | 'dark';
    /** Keep it between renders. */
    ports: WorldRoomPorts;
    surroundings: RoomSurroundings | undefined;
}

export function RoomDesignTab({ theme, ports: { readModel, ...host }, ...rail }: RoomDesignTabProps) {
    const palette = useRoomPalette(theme);
    return <RoomDesignerRail {...rail} modelFiles={MODEL_FILES_OFFERED} palette={palette} ports={readModel ? { ...host, readModel } : host} />;
}
