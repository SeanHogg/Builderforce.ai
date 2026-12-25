import type { RoomFurnitureKind } from '@builderforce/creation-canvas-contract';
import type { RoomColorRole } from './roomSeating';

/**
 * Which palette role paints each furniture kind (the mockup's `furnitureMesh`, M:1645-1667), read by the furniture's mesh
 * and by the room designer's colour swatch. A kind with a natural colour (`ROOM_FURNITURE_SPECS`) or a colour of its own
 * takes that first. Data only: no three.js.
 */
export const FURNITURE_ROLE: Readonly<Record<RoomFurnitureKind, RoomColorRole>> = {
  tableRound: 'wood', tableLong: 'wood', desk: 'wood', shelf: 'wood',
  chair: 'fabric', stool: 'fabric', sofa: 'fabric', rug: 'fabric',
  counter: 'enamel', fridge: 'enamel', whiteboard: 'enamel', lamp: 'enamel',
  partition: 'partition', poster: 'poster', screen: 'bezel', plant: 'pot', model: 'metal',
};
