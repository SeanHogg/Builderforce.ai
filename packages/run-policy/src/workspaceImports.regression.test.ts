import { MAX_MODEL_FAILOVERS } from '@builderforce/agent-stall';
import { expect, it } from 'vitest';
import { initialRunPolicy } from './index.js';

it('regression: standalone run-policy uses the workspace stall recovery budget', () => {
  expect(initialRunPolicy().options.maxFailovers).toBe(MAX_MODEL_FAILOVERS);
});
