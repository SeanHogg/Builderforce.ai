/** Public run-delta contract (PRD 41 §C4). Hosts implement DeltaPorts for I/O. */
export * from './contract/analyzers.js';
export * from './contract/cards.js';
export * from './contract/inputs.js';
export type { DeltaRegistries, LayerSpec, StrideCategory } from './contract/registries.js';
export * from './contract/result.js';
export * from './contract/rules.js';
export { groupInOrder } from './groupInOrder.js';
