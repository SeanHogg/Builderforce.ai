import type { RenderFurnitureModel } from '@builderforce/stage3d';
import { RoomMeshModel } from '../world3d/RoomMeshModel';

/** An uploaded piece of furniture, loaded through the board's own once-per-file mesh cache. */
export const renderRoomModel: RenderFurnitureModel = ({ model, color, fallback, size }) => (
  <RoomMeshModel url={model.url} format={model.format} color={color} fallback={fallback} size={size} />
);
