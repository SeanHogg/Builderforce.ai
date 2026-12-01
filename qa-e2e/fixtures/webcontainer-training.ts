import { BPETokenizer, EvermindLM, EvermindModelPackage, exportSafetensors, namedTensors, tokenizerJson } from '@seanhogg/builderforce-memory-engine';
import { baseFromCheckpoint, loadTrainingServiceArtifact, readTrainingServiceFiles, TrainingAdapterError } from '../../frontend/src/lib/training/trainingServiceAdapter';

const tokenizer = new BPETokenizer();
tokenizer.train(['hello from the training worker'], { numMerges: 8 });
const base = new EvermindLM({ vocabSize: tokenizer.vocabSize, dModel: 8, numLayers: 1, hiddenDim: 16, seed: 7 });
const embedding = namedTensors(base).find(tensor => tensor.name.includes('embed'))!;

window.referenceTrainingFiles = (script, onSave) => ({
  'builderforce.json': JSON.stringify({ version: 1, services: { train: { runtime: 'python-training', command: 'python train.py' } } }),
  'training-input.json': JSON.stringify(Array.from(embedding.data)),
  'train.py': [
    'import json',
    'import bfwc.training',
    'with open("training-input.json") as f: weights = json.load(f)',
    'rows = len(weights) // 8',
    'checkpoint_dir = bfwc.training.artifact_dir()',
    script,
    'bfwc.training.save()',
    onSave,
  ].join('\n'),
});

window.trainingFiles = async () => [...(await readTrainingServiceFiles({ projectId: '42', serviceId: 'train' })).keys()];
window.trainedToken = async () => {
  try {
    const artifact = await loadTrainingServiceArtifact({ projectId: '42', serviceId: 'train' }, () =>
      baseFromCheckpoint(exportSafetensors(base), tokenizerJson(tokenizer), 'reference-base'));
    const trained = EvermindModelPackage.fromBlob(artifact.evermindPackage).loadLM();
    const logits = trained.forward([1]).logits[0]!;
    const baseLogits = base.forward([1]).logits[0]!;
    if (!logits.every(Number.isFinite) || logits.every((value, i) => value === baseLogits[i])) {
      throw Error('The recovered checkpoint did not produce trained, finite logits.');
    }
    return trained.generate([1], { maxNewTokens: 1, temperature: 0 })[0]!;
  } catch (error) {
    if (error instanceof TrainingAdapterError && error.issue === 'noSave') return null;
    throw error;
  }
};

