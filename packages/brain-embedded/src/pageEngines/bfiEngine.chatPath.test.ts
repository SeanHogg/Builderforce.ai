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
function chatOver(device: LocalDeviceSupport, onGpu: () => Promise<unknown> = async () => loaded, chat: BfiEngineInstance['chat'] = streaming, open?: () => Promise<never>, onCpu: () => Promise<unknown> = async () => loaded) {
  const opened: string[] = [];
  let time = 0;
  const { module } = fakeBfi(streaming, async (o) => {
    opened.push(String(o?.backend));
    if (open) return open();
    const { instance } = fakeBfi(chat);
    instance.load.mockImplementation(o?.backend === 'cpu' ? onCpu : onGpu);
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

describe('a failure of the model or the conversation, not of the GPU', () => {
  it.each([
    ['cpu_memory_exceeded: weights + KV over 4 GiB', 'cpu_memory_exceeded'],
    ['load_failed: bad header', 'bfi_load_failed'],
    ['unsupported_architecture: mamba', 'architecture_unsupported'],
  ])('regression: "%s" at load', async (refusal, code) => {
    const error = await chatOver(gpu, async () => Promise.reject(new Error(refusal))).failure();
    expect(chatErrorAction(error)).toEqual(verdict(code));
    expect(chatErrorAction(error.message)).toEqual(verdict(code));
    expect(error.message).toContain(refusal);
  });

  it('regression: a conversation over the model\'s window', async () => {
    const error = await chatOver(gpu, undefined, async () => Promise.reject(new Error('context_exceeded: 40000 > 32768'))).failure();
    expect(error).toMatchObject({ status: 413 });
    expect(chatErrorAction(error.message)).toEqual(verdict('context_exceeded'));
  });
});

/** How many turns, one every GPU_RETRY_MS, ask the GPU for a model it never has memory for. */
async function asksOfTheGpu(device: LocalDeviceSupport, turns: number): Promise<number> {
  const onGpu = vi.fn(async () => Promise.reject(new Error('gpu_out_of_memory: weight upload')));
  const chat = chatOver(device, onGpu);
  for (let turn = 0; turn < turns; turn += 1) {
    await chat.text().catch(() => undefined);
    chat.wait(GPU_RETRY_MS);
  }
  return onGpu.mock.calls.length;
}

it('regression: with no CPU to answer, the GPU is asked again after every first wait; with one, ever less often', async () => {
  expect(await asksOfTheGpu(gpu, 8)).toBe(8);
  expect(await asksOfTheGpu(withCpu({ maxMemoryBytes: 1 }), 8)).toBe(8);
  expect(await asksOfTheGpu(withCpu(), 8)).toBe(4);
});

it('regression: a model the CPU failed to load too does not wait longer each time', async () => {
  const onGpu = vi.fn(async () => Promise.reject(new Error('gpu_out_of_memory: weight upload')));
  const chat = chatOver(withCpu(), onGpu, undefined, undefined, async () => Promise.reject(new Error('cpu_memory_exceeded: too big')));
  for (let turn = 0; turn < 4; turn += 1) {
    expect(chatErrorAction(await chat.failure())).toEqual(verdict('cpu_memory_exceeded'));
    chat.wait(GPU_RETRY_MS);
  }
  expect(onGpu).toHaveBeenCalledTimes(4);
});

it('regression: a model the engine itself moved off the GPU is refused later in the words of that move', async () => {
  const moved = { ...loaded, fallback: { code: 'unsupported_type', detail: 'blk.0.attn_q.weight is Q3_K' } };
  const chat = chatOver(gpu, async () => moved);
  expect(await chat.text()).toBe('Hello');
  // This device's record has no CPU backend to place it on, and the GPU is not asked again.
  const error = await chat.failure();
  expect(chatErrorAction(error)).toEqual(verdict('bfi_unsupported_type'));
  expect(error.message).toContain('unsupported_type: blk.0.attn_q.weight is Q3_K');
});

it('regression: a move off the GPU for a reason the chat has no words for does not hide the fit\'s own', async () => {
  const moved = { ...loaded, fallback: { code: 'a_later_code', detail: 'of a newer engine' } };
  const chat = chatOver(gpu, async () => moved);
  expect(await chat.text()).toBe('Hello');
  const error = await chat.failure();
  expect(error.message).not.toContain('a_later_code');
  expect(chatErrorAction(error)).toEqual(verdict('gpu_refused'));
});

it('regression: when the CPU failed after the GPU refused, a turn inside the wait gives the CPU\'s reason first', async () => {
  const cpu = { ...roomyCpu };
  const chat = chatOver(
    { ...gpu, backends: { cpu } },
    async () => Promise.reject(new Error('gpu_out_of_memory: weight upload')),
    undefined,
    undefined,
    async () => Promise.reject(new Error('load_failed: bad header')),
  );
  expect(chatErrorAction(await chat.failure())).toEqual(verdict('bfi_load_failed'));
  // The CPU is not tried again: the device has less memory for it now.
  cpu.maxMemoryBytes = 1;
  const error = await chat.failure();
  expect(chatErrorAction(error)).toEqual(verdict('bfi_load_failed'));
  expect(chatErrorAction(error.message)).toEqual(verdict('bfi_load_failed'));
  expect(error.message).toContain('gpu_out_of_memory: weight upload');
  expect(chat.opened).toEqual(['webgpu', 'cpu']);
});

it('regression: a load that fails with a code of a later engine is told in general words, and the log keeps the engine\'s', async () => {
  const error = await chatOver(gpu, async () => Promise.reject(new Error('a_later_code: of a newer engine'))).failure();
  expect(chatErrorAction(error)).toEqual(verdict('bfi_engine_unavailable'));
  expect(chatErrorAction(error.message)).toEqual(verdict('bfi_engine_unavailable'));
  expect(vi.mocked(console.warn).mock.calls.flat().join()).toContain('a_later_code: of a newer engine');
});

it('regression: a model the engine does not know is not told as a cloud provider\'s code', async () => {
  expect(chatErrorAction(await chatOver(gpu).failure('gone'))).toEqual(verdict('local_model_not_found'));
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

  it('regression: is told in the words of a family no local engine loads, on that turn and the next', async () => {
    const chat = chatOver(withCpu({ architectures: ['llama'] }), refuse);
    expect(chatErrorAction(await chat.failure(OWN!.model))).toEqual(verdict('architecture_unsupported'));
    expect(chatErrorAction(await chat.failure(OWN!.model))).toEqual(verdict('architecture_unsupported'));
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
