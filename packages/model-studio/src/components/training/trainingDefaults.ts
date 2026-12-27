import { evaluateDatasetUse, normalizeClassifications, normalizeUsePolicy } from '@builderforce/creation-canvas-contract';
import type { TrainingConfig, Dataset } from '../../types';

export const DEFAULT_CONFIG: TrainingConfig = {
  baseModel: 'evermind-browser-500k',
  capabilityPrompt: '',
  loraRank: 8,
  epochs: 3,
  batchSize: 4,
  learningRate: 0.0002,
};

export function trainingPermission(dataset: Dataset) {
  return evaluateDatasetUse('training', normalizeClassifications(dataset.classifications), normalizeUsePolicy(dataset.use_policy));
}
