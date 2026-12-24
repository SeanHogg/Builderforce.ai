import { describe, expect, it } from 'vitest';
import { TRAIN_METHODS } from '@builderforce/model-artifact';
import { BROWSER_RUNGS, browserRung, isBrowserTrainMethod, trainingTextsFromJsonl } from './browserRungs';

describe('BROWSER_RUNGS (registry data)', () => {
  it('has one rung per weight-training method in TRAIN_METHODS, reading the shape the method needs', () => {
    const trainable = TRAIN_METHODS.filter((entry) => entry.id !== 'rag-index');
    expect(Object.keys(BROWSER_RUNGS).sort()).toEqual(trainable.map((entry) => entry.id).sort());
    for (const entry of trainable) {
      expect(isBrowserTrainMethod(entry.id)).toBe(true);
      expect(browserRung(entry.id as keyof typeof BROWSER_RUNGS).data).toBe(entry.needs);
    }
    expect(isBrowserTrainMethod('rag-index')).toBe(false);
  });

  it('lora trains only the adapter; cpt and full train every weight', () => {
    expect(BROWSER_RUNGS.lora.trainable).toBe('adapter');
    expect(BROWSER_RUNGS.cpt.trainable).toBe('all');
    expect(BROWSER_RUNGS.full.trainable).toBe('all');
  });

  it('an absent method is the adapter rung (jobs before Phase 5)', () => {
    expect(browserRung(undefined)).toBe(BROWSER_RUNGS.lora);
  });
});

describe('trainingTextsFromJsonl', () => {
  const instruction = '{"instruction":"Explain","input":"x","output":"y"}\n{"instruction":"Q","output":"A"}\n';
  const corpus = '{"text":"Raw handbook paragraph."}\n\n{"text":"Second page","group":"doc-1"}\n';

  it('cpt reads CorpusRow text', () => {
    expect(trainingTextsFromJsonl(corpus, 'cpt')).toEqual({ texts: ['Raw handbook paragraph.', 'Second page'], errors: [] });
  });

  it('lora and full read DatasetRow instruction/input/output, joined as the trainer always has', () => {
    for (const method of ['lora', 'full'] as const) {
      expect(trainingTextsFromJsonl(instruction, method)).toEqual({ texts: ['Explain\nx\ny', 'Q\nA'], errors: [] });
    }
  });

  it('regression: a line that is not a row of the rung shape is REPORTED, not trained on as raw text', () => {
    const parsed = trainingTextsFromJsonl('not json\n{"text":"only corpus"}\n', 'lora');
    expect(parsed.texts).toEqual([]);
    expect(parsed.errors.map((e) => e.line)).toEqual([1, 2]);
    expect(trainingTextsFromJsonl(instruction, 'cpt').errors).toHaveLength(2);
  });
});
