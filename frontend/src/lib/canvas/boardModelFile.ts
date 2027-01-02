import type { RoomFurnitureModel } from '@builderforce/creation-canvas-contract';
import type { CanvasObjectData } from '@/domains/canvas/domain/canvasObject';
import { isDeviceMediaUrl } from '@/lib/canvasMediaStore';
import { creativeMeshGeometry } from '@/lib/creationDeliverables';
import { isOwnMedia } from './folderOffices';

/**
 * The file a 3D model on the board IS, for the World's plinth and the model's own surface to draw: one that was dropped here or
 * exported, kept on this device or among the account's own uploads. Nothing for a model built here from parts: its parts are drawn.
 */
export function boardModelFile(data: CanvasObjectData): RoomFurnitureModel | undefined {
  if (data.kind !== 'model3d' || data.modelState) return undefined;
  const file = creativeMeshGeometry(data);
  return file && (isDeviceMediaUrl(file.url) || isOwnMedia(file.url)) ? file : undefined;
}
