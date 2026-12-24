import { describe, expect, it } from 'vitest';
import {
  ARTIFACT_FORMATS,
  ARTIFACT_FORMAT_IDS,
  CLIENT_EVAL_FORMATS,
  ENGINE_IDS,
  SERVER_EVAL_ENGINES,
  acceptsClientEval,
  artifactFormat,
  isArtifactFormat,
  reachableEngines,
} from './formats';
import { TRAIN_METHODS } from './training';

describe('ARTIFACT_FORMATS contract', () => {
  it('lists every format exactly once', () => {
    expect([...ARTIFACT_FORMAT_IDS].sort()).toEqual(['evermind', 'gguf', 'hf-bundle', 'lora-adapter', 'onnx', 'safetensors']);
    expect(new Set(ARTIFACT_FORMAT_IDS).size).toBe(ARTIFACT_FORMATS.length);
  });

  it.each(ARTIFACT_FORMATS.map((entry) => [entry.id, entry] as const))('%s has a validator and reaches an engine', (_id, entry) => {
    expect(entry.validatorId).toBeTruthy();
    expect(reachableEngines(entry.id).length).toBeGreaterThan(0);
    for (const engine of entry.runsOn) expect(ENGINE_IDS).toContain(engine);
  });

  it('a bundle format names the files it requires; a single-file format names its extension', () => {
    for (const entry of ARTIFACT_FORMATS) {
      if (entry.validatorId === 'per-file') {
        expect(entry.ext).toBeNull();
        expect(entry.requiredFiles.length).toBeGreaterThan(0);
      } else {
        expect(entry.ext).toMatch(/^\.[a-z]+$/);
        expect(entry.requiredFiles).toEqual([]);
      }
    }
  });

  it('only a single-file format declares sidecars, each matched by name or extension', () => {
    for (const entry of ARTIFACT_FORMATS) {
      if (entry.ext === null) expect(entry.sidecars).toEqual([]);
      for (const sidecar of entry.sidecars) expect(sidecar.name ?? sidecar.ext).toBeTruthy();
    }
    expect(artifactFormat('evermind').sidecars).toEqual([{ name: 'tokenizer.json', validatorId: 'json' }]);
  });

  it('every format a train method produces is trainable', () => {
    for (const method of TRAIN_METHODS) {
      for (const format of method.produces) expect(artifactFormat(format).trainable).toBe(true);
    }
  });

  it('every format can be evaluated on each engine that serves it (evalOn is a superset of runsOn)', () => {
    for (const entry of ARTIFACT_FORMATS) {
      for (const engine of entry.runsOn) expect(entry.evalOn).toContain(engine);
      for (const engine of entry.evalOn) expect(ENGINE_IDS).toContain(engine);
    }
  });

  it('torch-notebook evaluates notebook-trained weights but serves nothing', () => {
    for (const entry of ARTIFACT_FORMATS) expect(entry.runsOn).not.toContain('torch-notebook');
    for (const format of ['safetensors', 'hf-bundle', 'lora-adapter'] as const) expect(artifactFormat(format).evalOn).toContain('torch-notebook');
    for (const format of ['evermind', 'gguf', 'onnx'] as const) expect(artifactFormat(format).evalOn).not.toContain('torch-notebook');
  });

  it('regression: reachableEngines stays serving-only (no eval-only engine leaks into it)', () => {
    for (const entry of ARTIFACT_FORMATS) expect(reachableEngines(entry.id)).not.toContain('torch-notebook');
  });

  it('regression: a client eval stands only for a format no server engine can evaluate (acceptsClientEval)', () => {
    expect(acceptsClientEval('evermind')).toBe(false);
    for (const format of ['gguf', 'onnx', 'safetensors', 'lora-adapter', 'hf-bundle'] as const) expect(acceptsClientEval(format)).toBe(true);
    expect([...CLIENT_EVAL_FORMATS].sort()).toEqual(['gguf', 'hf-bundle', 'lora-adapter', 'onnx', 'safetensors']);
    for (const engine of SERVER_EVAL_ENGINES) expect(ENGINE_IDS).toContain(engine);
  });

  it('isArtifactFormat accepts registry ids only', () => {
    expect(isArtifactFormat('gguf')).toBe(true);
    expect(isArtifactFormat('huggingface')).toBe(false);
    expect(isArtifactFormat(3)).toBe(false);
  });
});
