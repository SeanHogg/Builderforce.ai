/** What a host needs to enter an object: the contract, the registry, and the two steps that turn a reading into words and a diagram. */
export type * from './types.js';
export type * from './readings.js';
export { ANATOMY_NAMESPACE, resolveAnatomyText, type AnatomyTranslate } from './text.js';
export { anatomyDiagram, type AnatomyDiagram, type AnatomyDiagramEdge, type AnatomyDiagramNode } from './flow.js';
export { hasOwnAnatomy, OBJECT_ANATOMIES, objectAnatomyOf, readObjectAnatomy, type ObjectAnatomyReading } from './registry.js';
