import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BFI_ENGINE_BASE_URL, localModelFit, tenantCatalogRows, type LocalCpuSupport, type LocalDeviceSupport } from '@seanhogg/builderforce-local-inference';
import { chatErrorAction } from '../chatError';
import { localTransport } from '../localFirstTransport';
import { providerFailureEvent } from '../providerFailure';
import { streamChatCompletion } from '../streamChatCompletion';
import { BONSAI, contentChunk, fakeBfi, fakeStore, gpu, roomyCpu, streaming } from '../test/fakeBfi';
import { GPU_RETRY_MS } from './bfiCpuRetry';
import { BFI_ENGINE_CREATE_TIMEOUT_MS } from './bfiCreate';
import { createBfiEngine, type BfiEngineInstance } from './bfiEngine';
import { pageEnginesFetch } from './fetchShim';

/**
 * An engine failure all the way to the chat: the engine's rejection, the page shim's answer, the shared
 * streamer's error and the verdict the banner words (brain-ui `localEngineMessages.test.tsx` has the sentence).
 */
const REF = `local/bfi/${BONSAI}`;
/** A person's own model, which names its family; a catalog row does not. */
const [OWN] = tenantCatalogRows([{ id: 'own', format: 'gguf', architecture: 'qwen3', files: [{ path: 'model.gguf', bytes: 1_000 }] }]);
const withCpu = (cpu: Partial<LocalCpuSupport> = {}): LocalDeviceSupport => ({ ...gpu, backends: { cpu: { ...roomyCpu, ...cpu } } });
const loaded = { arch: 'qwen3', contextTokens: 8192, vocab: 1, params: 1 };

beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => undefined));
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** A chat over a page engine: `onGpu` loads a model on the GPU, `chat` answers wherever it runs. */
function chatOver(device: LocalDeviceSupport, onGpu: () => Promise<unknown> = async () => loaded, chat: BfiEngineInstance['chat'] = streaming, open?: () => Promise<never>) {
  const opened: string[] = [];
  let time = 0;
  const { module } = fakeBfi(streaming, async (o) => {
    opened.push(String(o?.backend));
    if (open) return open();
    const { instance } = fakeBfi(chat);
    if (o?.backend !== 'cpu') instance.load.mockImplementation(onGpu);
    return instance;
  });
  module.BfiEngine.support = async () => device;
  const engine = createBfiEngine({
    loadBfi: async () => module,
    store: fakeStore([REF, OWN!.ref]),
    rows: () => [OWN!],
    advisor: { place: async (row, support) => ({ fit: localModelFit(row, support), observe: (chunks) => chunks }) },
    now: () => time,
  });
  const transport = localTransport({ baseUrl: BFI_ENGINE_BASE_URL }, pageEnginesFetch([engine]));
  const send = (model = BONSAI) => streamChatCompletion({ transport, model, messages: [{ role: 'user', content: 'x' }] });
  return {
    opened,
    text: async (model?: string) => (await send(model)).text,
    /** The turn's failure, as the run loop catches it. */
    failure: (model?: string) => send(model).then(() => expect.unreachable('the turn should fail'), (e: unknown) => e as Error),
    wait: (ms: number) => void (time += ms),
  };
}

const verdict = (engineCode: string) => ({ kind: 'local_engine_failed', engineCode });

describe('a failed turn reaches the chat under a code it words', () => {
  it('regression: a GPU lost partway through an answer', async () => {
    const chat = chatOver(gpu, undefined, async (_json, onChunk) => {
      onChunk(contentChunk('Hel'));
      throw new Error('webgpu_unavailable: the GPU device was lost');
    });
    const error = await chat.failure();
    expect(error.message).toContain('mid-answer');
    expect(chatErrorAction(error)).toEqual(verdict('webgpu_unavailable'));
    // The transcript keeps only the text of the failure.
    expect(chatErrorAction(error.message)).toEqual(verdict('webgpu_unavailable'));
  });

  it('regression: a GPU that does not open within the limit', async () => {
    vi.useFakeTimers();
    const failure = chatOver(gpu, undefined, undefined, () => new Promise<never>(() => undefined)).failure();
    await vi.advanceTimersByTimeAsync(BFI_ENGINE_CREATE_TIMEOUT_MS + 2_000);
    expect(chatErrorAction(await failure)).toEqual(verdict('webgpu_unavailable'));
  });

  it('a device with no GPU at all is not an engine that stopped', () => {
    expect(chatErrorAction(new Error('webgpu_unavailable'))).toBeNull();
  });

  it.each([
    ['gpu_out_of_memory: weight upload', 'gpu_out_of_memory'],
    ['load_failed: GPU allocation failed: weight upload: Out of Memory', 'gpu_out_of_memory'],
    ['gpu_buffer_limit: token_embd.weight needs 300 MB, one buffer holds 256 MB', 'gpu_buffer_limit'],
  ])('regression: "%s", and the turn after it, which does not ask the GPU again', async (refusal, code) => {
    const chat = chatOver(gpu, async () => Promise.reject(new Error(refusal)));
    expect(chatErrorAction(await chat.failure())).toEqual(verdict(code));
    expect(chatErrorAction(await chat.failure())).toEqual(verdict(code));
  });

  it('regression: a conversation the model\'s own template refuses is a 400 told once: no CPU, no GPU move, no retry', async () => {
    const template = vi.fn(async () => Promise.reject(new Error('prompt_refused: Conversation roles must alternate user/assistant/user/assistant/...')));
    const chat = chatOver(withCpu(), undefined, template);
    const error = await chat.failure();
    expect(error).toMatchObject({ status: 400, code: 'prompt_refused' });
    expect(chatErrorAction(error)).toEqual(verdict('prompt_refused'));
    expect(providerFailureEvent(error)).toBeNull();
    expect(template).toHaveBeenCalledTimes(1);
    expect(chat.opened).toEqual(['webgpu']);
    // Nothing is held against the GPU: the next conversation runs there, on the same engine.
    await chat.failure();
    expect(chat.opened).toEqual(['webgpu']);
  });
});

describe('a family the GPU does not load', () => {
  const refuse = async () => Promise.reject(new Error('unsupported_architecture: qwen3'));

  it('regression: runs on the CPU when that engine lists the family', async () => {
    const chat = chatOver(withCpu({ architectures: ['qwen3'] }), refuse);
    expect(await chat.text(OWN!.model)).toBe('Hello');
    expect(chat.opened).toEqual(['webgpu', 'cpu']);
  });

  it('is not tried on a CPU engine that does not', async () => {
    const chat = chatOver(withCpu({ architectures: ['llama'] }), refuse);
    expect((await chat.failure(OWN!.model)).message).toContain('unsupported_architecture');
    expect(chat.opened).toEqual(['webgpu']);
  });
});

it('regression: a GPU that took the model again starts the waits over', async () => {
  let free = false;
  let lost = false;
  const chat = chatOver(
    withCpu(),
    async () => (free ? loaded : Promise.reject(new Error('gpu_out_of_memory: weight upload'))),
    async (...args) => (lost ? Promise.reject(new Error('webgpu_unavailable: the GPU device was lost')) : streaming(...args)),
  );
  const turnAfter = async (ms: number): Promise<string[]> => {
    chat.wait(ms);
    chat.opened.length = 0;
    await chat.text();
    return [...chat.opened];
  };
  expect(await turnAfter(0)).toEqual(['webgpu', 'cpu']);
  // The CPU engine that answered is still open: only the GPU is asked again.
  expect(await turnAfter(GPU_RETRY_MS)).toEqual(['webgpu']);
  // Refused twice in a row: a first wait is no longer enough.
  expect(await turnAfter(GPU_RETRY_MS)).toEqual([]);
  free = true;
  expect(await turnAfter(GPU_RETRY_MS)).toEqual(['webgpu']);

  // The device goes away once, and the model is refused when it is loaded again.
  lost = true;
  await chat.failure();
  lost = free = false;
  expect(await turnAfter(0)).toEqual(['webgpu']);
  expect(await turnAfter(GPU_RETRY_MS)).toEqual(['webgpu']);
});
