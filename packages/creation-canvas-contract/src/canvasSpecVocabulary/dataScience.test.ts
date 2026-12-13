import { describe, expect, it } from 'vitest';
import { DATA_SCIENCE_SPEC_FLAGS } from './dataScience.js';

describe('data-science spec flags', () => {
  it('regression: a training run\'s recorded evidence is derived, while its dataset binding stays authored', () => {
    const run = DATA_SCIENCE_SPEC_FLAGS.trainingRun;
    for (const name of ['jobId', 'baseModel', 'hyperparameters', 'runStatus', 'lossCurve', 'scorecard', 'evaluatedAt']) {
      expect(run[name]).toEqual({ derived: true });
    }
    expect(run.datasetObjectId).toEqual({});
  });

  it('regression: label-set agreement is derived and computed, its samples and labels derived only', () => {
    expect(DATA_SCIENCE_SPEC_FLAGS.labelSet.agreement).toEqual({ derived: true, computed: true });
    expect(DATA_SCIENCE_SPEC_FLAGS.labelSet.samples).toEqual({ derived: true });
    expect(DATA_SCIENCE_SPEC_FLAGS.labelSet.labels).toEqual({ derived: true });
  });

  it('regression: a prompt\'s library binding is bookkeeping, not derived, so a patch can still reach it', () => {
    expect(DATA_SCIENCE_SPEC_FLAGS.prompt.entryId).toEqual({ bookkeeping: true });
    expect(DATA_SCIENCE_SPEC_FLAGS.prompt.versions).toEqual({ bookkeeping: true });
    expect(DATA_SCIENCE_SPEC_FLAGS.model.sources).toEqual({ bookkeeping: true });
  });
});
