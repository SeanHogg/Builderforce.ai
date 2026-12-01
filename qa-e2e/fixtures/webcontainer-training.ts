import { BPETokenizer, EvermindLM, EvermindModelPackage, exportSafetensors, namedTensors, tokenizerJson } from '@seanhogg/builderforce-memory-engine';
import { loadTrainingServiceArtifact, readTrainingServiceFiles, TrainingAdapterError } from '../../frontend/src/lib/training/trainingServiceAdapter';

const tokenizer = new BPETokenizer();
tokenizer.train(['hello from the training worker'], { numMerges: 8 });
const base = new EvermindLM({ vocabSize: tokenizer.vocabSize, dModel: 8, numLayers: 1, hiddenDim: 16, seed: 7 });
const embedding = namedTensors(base).find(tensor => tensor.name.includes('embed'))!;

// The backend queries the host gateway as its own process. The unrelated service has no model address.
const inferenceSource = `
require('http').createServer(async (req, res) => {
  try {
    const model = req.url.includes('denied') ? 'local:training/bystander' : 'local:training/train';
    const reply = await fetch(process.env.AI_BASE_URL + '/chat/completions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages: [{ role: 'user', content: 'hello' }], max_tokens: 1 }),
    });
    res.writeHead(reply.status);
    res.end(await reply.text());
  } catch (error) {
    res.writeHead(500);
    res.end(String(error));
  }
}).listen(3001);
`;

window.referenceTrainingFiles = (script, onSave) => ({
  'builderforce.json': JSON.stringify({
    version: 1,
    services: {
      train: { runtime: 'python-training', command: 'python train.py' },
      inference: { runtime: 'node', role: 'backend', command: 'node infer.cjs', port: 3001, uses: ['trained'] },
      bystander: { runtime: 'node', role: 'backend', command: 'node bystander.cjs', port: 3002 },
      web: { runtime: 'node', role: 'frontend', command: 'node web.cjs', port: 3000, dependsOn: ['inference', 'bystander'] },
    },
    ingress: { routes: [{ path: '/api/inference', service: 'inference' }, { path: '/api/bystander', service: 'bystander' }, { path: '/', service: 'web' }] },
    resources: { trained: { type: 'ai', models: ['local:training/train'] } },
  }),
  'web.cjs': "require('http').createServer((req, res) => { res.setHeader('content-type', 'text/html'); res.end('<body>Local inference</body>'); }).listen(3000)",
  'infer.cjs': inferenceSource,
  'bystander.cjs': "require('http').createServer((req, res) => res.end(JSON.stringify({ granted: Boolean(process.env.AI_BASE_URL) }))).listen(3002)",
  'base.txt': new Uint8Array(exportSafetensors(base)).toBase64(),
  'tokenizer.json': JSON.stringify(tokenizerJson(tokenizer)),
  'training-input.json': JSON.stringify(Array.from(embedding.data)),
  'train.py': [
    'import json, base64, shutil',
    'import bfwc.training',
    'with open("training-input.json") as f: weights = json.load(f)',
    'rows = len(weights) // 8',
    'checkpoint_dir = bfwc.training.artifact_dir()',
    'with open("base.txt") as src, open(checkpoint_dir + "/base_model.safetensors", "wb") as dest: dest.write(base64.b64decode(src.read()))',
    'shutil.copyfile("tokenizer.json", checkpoint_dir + "/tokenizer.json")',
    script,
    'bfwc.training.save()',
    onSave,
  ].join('\n'),
});

window.trainingFiles = async () => [...(await readTrainingServiceFiles({ projectId: '42', serviceId: 'train' })).keys()];
window.trainedToken = async () => {
  try {
    const artifact = await loadTrainingServiceArtifact({ projectId: '42', serviceId: 'train' });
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

