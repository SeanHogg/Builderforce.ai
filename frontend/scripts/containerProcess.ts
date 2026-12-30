/**
 * One disposable WebContainer per worker. Both hosts ship this fixed program as
 * compiled code. No source interpreter, workspace mount or package installation.
 */
import { Kernel, type Program } from '@seanhogg/builderforce-webcontainers-core';
import { runContainerTraining } from '../../packages/model-studio/src/engine/containerTraining';
import { trainingFileBuffer, validateContainerRequest, type ContainerTrainingRequest } from '../../packages/model-studio/src/engine/containerTypes';
import { startTrainingMemory } from '../src/lib/modelStudio/containerMemory';

type Launch = { request: ContainerTrainingRequest; base?: ArrayBuffer };

const train: Program = async ({ system: { fs } }) => {
  const json = fs.readFile('/request.json');
  const checkpoint = fs.readFile('/base.bin');
  if (typeof json !== 'string' || typeof checkpoint === 'string') return 1;
  const result = await runContainerTraining(JSON.parse(json), checkpoint && trainingFileBuffer(checkpoint));
  for (const part of ['base', 'model', 'adapter'] as const) fs.writeFile('/out-' + part, new Uint8Array(result[part]));
  fs.writeFile('/report.json', JSON.stringify(result.report));
  return 0;
};

async function run({ request, base }: Launch) {
  validateContainerRequest(request, base);
  const kernel = new Kernel({ programs: { train }, fetch: async () => { throw Error(); } });
  const { fs } = kernel;
  fs.writeFile('/request.json', JSON.stringify(request));
  if (base) fs.writeFile('/base.bin', new Uint8Array(base));
  const memory = startTrainingMemory();
  try {
    if (await kernel.run('train').wait() !== 0) throw Error();
  } finally {
    memory?.stop();
  }
  const binary = (part: string) => trainingFileBuffer(fs.readFile('/out-' + part));
  const report = fs.readFile('/report.json');
  if (typeof report !== 'string') throw Error();
  const result = { report: JSON.parse(report), base: binary('base'), model: binary('model'), adapter: binary('adapter') };
  memory?.attach(result.report);
  self.postMessage({ type: 'result', result }, { transfer: [result.base, result.model, result.adapter] });
}

if (typeof document === 'undefined') self.addEventListener('message', (event: MessageEvent<Launch>) => {
  // Never forward an error containing training text.
  void run(event.data).catch(() => self.postMessage({ type: 'error' }));
}, { once: true });
