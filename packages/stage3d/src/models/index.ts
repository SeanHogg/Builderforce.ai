/**
 * `@builderforce/stage3d/models` — THE ONE engine for 3D model files: reading an uploaded model, and writing and reading a twin of the
 * World. It pulls three's loader and exporter, so a host imports it lazily (`import('@builderforce/stage3d/models')`). Reading plain
 * triangles for a flat preview needs none of this: `@builderforce/stage3d/models/mesh`.
 */

export { importModel, readTwinModelInSlices, withinOnePiece, type ImportedModel, type ModelReport } from './importModel';
export type { ModelFile, ModelUnit } from './openModel';
export {
  MODEL_LIMITS, MODEL_REFUSALS, MODEL_WARNINGS, ModelRefused, largestNames,
  type ModelLimits, type ModelRefusal, type ModelRefusalDetail, type ModelWarning,
} from './modelLimits';
export { exportTwin, type ExportedTwin } from './twin/twinExport';
export type {
  OmittedTwinPart, TwinClassified, TwinDocument, TwinField, TwinLayer, TwinLevel, TwinPiece, TwinPiecePrivate,
} from './twin/twinDocument';
export { TWIN_WORLD_MAX, TWIN_WORLD_VERSION, type TwinWorld, type TwinWorldSession } from './twin/twinWorld';
export type { TwinImage, TwinMaterial, TwinMesh, TwinModel, TwinNode, TwinTexture, TwinTextureSlot } from './twin/twinModel';
export { roomDesignOfTwin, twinOfRoomDesign, type RoomTwinOptions, type TwinScope } from './twin/twinRoom';
