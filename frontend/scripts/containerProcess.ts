/**
 * One disposable WebContainer per worker. Both hosts ship this fixed program as
 * compiled code. No source interpreter, workspace mount or package installation.
 */
import { createUsageSampler, Kernel, type Program } from '@seanhogg/builderforce-webcontainers-core';
import { runContainerTraining } from '../../packages/model-studio/src/engine/containerTraining';
import { validateContainerRequest, type ContainerTrainingRequest } from '../../packages/model-studio/src/engine/containerTypes';

type Launch = { request: ContainerTrainingRequest; base?: ArrayBuffer };

const train: Program = async ({ system: { fs } }) => {
  const json = fs.readFile('/request.json');
  const checkpoint = fs.readFile('/base.bin');
  if (typeof json !== 'string' || typeof checkpoint === 'string') return 1;
  const result = await runContainerTraining(JSON.parse(json), checkpoint && Uint8Array.from(checkpoint).buffer);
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
  // One sampler per disposable worker. The browser can include the page and
  // other workers in this sample. Never use it as a peak for any single arm.
  const sampler = createUsageSampler();
  sampler.report();
  const timer = setInterval(() => sampler.report(), 30_000);
  try {
    if (await kernel.run('train').wait() !== 0) throw Error();
  } finally {
    clearInterval(timer);
  }
  const binary = (part: string) => {
    const data = fs.readFile('/out-' + part);
    if (!(data instanceof Uint8Array) || !data.byteLength) throw Error();
    // A view can cover a subset of its buffer. Transfer only bytes belonging to this file.
    return data.byteOffset === 0 && data.byteLength === data.buffer.byteLength && data.buffer instanceof ArrayBuffer
      ? data.buffer : Uint8Array.from(data).buffer;
  };
  const report = fs.readFile('/report.json');
  if (typeof report !== 'string') throw Error();
  const result = { report: JSON.parse(report), base: binary('base'), model: binary('model'), adapter: binary('adapter') };
  const usage = sampler.report();
  const sample = 'sampledPeakAgentBytes' in usage ? usage.sampledPeakAgentBytes : undefined;
  if (typeof sample === 'number' && Number.isSafeInteger(sample) && sample > 0) result.report.sampledPeakAgentBytes = sample;
  self.postMessage({ type: 'result', result }, { transfer: [result.base, result.model, result.adapter] });
}

if (typeof document === 'undefined') self.addEventListener('message', (event: MessageEvent<Launch>) => {
  // Never forward an error containing training text.
  void run(event.data).catch(() => self.postMessage({ type: 'error' }));
}, { once: true });
